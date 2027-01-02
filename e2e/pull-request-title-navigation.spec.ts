import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

test('poll-only navigation and Back show the already rendered, numbered PR title', async () => {
  const root = 'https://github.com/acme/demo/pull';
  const bundle = path.resolve(__dirname, '../dist/chrome-edge');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
  });
  const diff = (id: string) => `<div id="diff-${id}"><div data-path="change-${id}.ts">File ${id}</div></div>`;
  try {
    await context.route(/^https?:\/\//, route => {
      const u = new URL(route.request().url());
      const page = /^\/acme\/demo\/pull\/(7|8|9)(\/files)?$/.exec(u.pathname);
      if (u.origin === 'https://github.com' && page) {
        if (page[2]) return route.fulfill({ contentType: 'text/html', body: diff(page[1]) });
        // The host updates the URL and review together, but emits neither
        // turbo:load nor pjax:end. Each title contains another PR's number.
        const heading = (n: string) => n === '9' ? `<div data-component="TitleArea">
          <h2 data-component="PH_Title"><div><a href="#top">Follow up #8</a><span>#9</span></div></h2>
          <h1 data-component="Heading"><span data-component="Text">Follow up <code>#8</code></span><span class="sr-only"> - #9</span></h1></div>`
          : `<h1 class="gh-header-title"><bdi class="js-issue-title markdown-title">${n === '7' ? 'Prepare #8' : 'Review #9'}</bdi>\n<span class="f1-light">#${n}</span></h1>`;
        return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="octolytics-dimension-repository_nwo" content="acme/demo">
          <main><section id="review">${heading('7')}</section>
          <a href="${root}/8/files" onclick="navigate(event,this)">Visit eight</a><a href="${root}/9" onclick="navigate(event,this)">Visit nine</a>
          <template id="pr8">${heading('8') + diff('8')}</template><template id="pr9">${heading('9')}</template></main>
          <script>function render(){const n=location.pathname.split('/')[4];review.replaceChildren(document.querySelector('#pr'+n).content.cloneNode(true))}
          function navigate(e,a){e.preventDefault();history.pushState(null,'',a.href);render()} addEventListener('popstate',render)</script>` });
      }
      const api = /^\/repos\/acme\/demo\/pulls\/(7|8|9)\/(files|comments)$/.exec(u.pathname);
      if (u.origin !== 'https://api.github.com' || !api) return route.abort();
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: api[2] === 'comments' ? [] : [{
        filename: `change-${api[1]}.ts`, sha: api[1].repeat(40), additions: 1, deletions: 0, changes: 1, status: 'modified',
      }] });
    });
    const page = await context.newPage();
    await page.goto(root + '/7?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true');
    const panel = page.locator('#treeglyph-root .treeglyph-side-bar-body-wrapper');
    const badge = panel.locator('a.branch-name');
    await expect(badge).toHaveText('Prepare #8');
    for (const [action, n, title] of [['Visit eight', '8', 'Review #9'], ['Visit nine', '9', 'Follow up #8'], ['Back', '8', 'Review #9']]) {
      if (action === 'Back') await page.goBack();
      else await page.getByRole('link', { name: action }).click();
      await expect(panel.locator(`a.node-item[title="change-${n}.ts"]`)).toHaveAttribute('href', `${root}/${n}/files#diff-${n}`);
      await expect(badge).toHaveAttribute('href', `${root}/${n}`);
      await expect(badge).toContainText(title);
    }
  } finally { await context.close(); }
});

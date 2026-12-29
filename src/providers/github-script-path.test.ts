import { generateManifest } from 'material-icon-theme';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceIconInRow } from '../lib/replace-icon';
import { observePage } from '../lib/replace-icons';
import github, { sidebarProvider } from './github';

vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: { getURL: (file: string) => `chrome-extension://test/${file}` },
  },
}));
vi.mock('../icon-list.json', () => ({
  default: Object.fromEntries(
    [
      'console',
      'docker',
      'file',
      'folder',
      'folder-git',
      'folder-symlink',
      'python',
      'ruby',
      'script-terminal',
      'script-terminal-light',
    ].map((icon) => [icon, `${icon}.svg`])
  ),
}));

const provider = github();
const manifest = generateManifest({});
const painted = (row: HTMLElement) =>
  row
    .querySelector('[data-treeglyph-icons-iconname]')
    ?.getAttribute('data-treeglyph-icons-iconname');
const waitForObserver = () => new Promise((resolve) => setTimeout(resolve, 0));

function directoryRow(
  path: string,
  branch = 'topic/scripts',
  file = path.split('/').pop()!
) {
  document.body.innerHTML = `<div id="repos-split-pane-content">
    <nav data-testid="breadcrumbs"><a data-testid="breadcrumbs-repo-link" href="/scripts/project/tree/${branch}">project</a></nav>
    <div class="react-directory-filename-column">
      <svg class="octicon-file"></svg><a href="/scripts/project/blob/${branch}/${path}"></a>
    </div></div>`;
  const row = document.querySelector<HTMLElement>(
    '.react-directory-filename-column'
  )!;
  row.querySelector('a')!.textContent = file;
  return row;
}

describe('extensionless script icons on GitHub', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.documentElement.dataset.colorMode = 'dark';
  });

  it.each([
    ['bin/deploy', 'script-terminal'],
    ['pkg with spaces/scripts/setup', 'script-terminal'],
    ['scripts/start  dev', 'script-terminal'],
    ['pkg/bin/nested/start', 'script-terminal'],
    ['deploy', 'file'],
    ['docs/deploy', 'file'],
    ['node_modules/.bin/deploy', 'file'],
    ['transcripts/deploy', 'file'],
    ['docs/Scripts/deploy', 'file'],
    ['bin/settings.unknown', 'file'],
    ['scripts/.hidden', 'file'],
    ['scripts/foo.sh', 'console'],
    ['bin/tool.py', 'python'],
    ['scripts/Dockerfile', 'docker'],
  ])('renders %s as %s without examining the file', (path, expected) => {
    const row = directoryRow(path);
    replaceIconInRow(row, provider, manifest);
    expect(painted(row)).toBe(`${expected}.svg`);
  });

  it.each(['ruby', 'file'])(
    'keeps an explicit %s override, even in bin',
    (icon) => {
      const row = directoryRow('bin/deploy');
      replaceIconInRow(row, provider, {
        ...manifest,
        fileNames: { ...manifest.fileNames, deploy: icon },
      });
      expect(painted(row)).toBe(`${icon}.svg`);
    }
  );

  it('uses the light terminal only for the path fallback, not an existing association', () => {
    document.documentElement.dataset.colorMode = 'light';
    const row = directoryRow('scripts/launch');
    replaceIconInRow(row, provider, manifest);
    expect(painted(row)).toBe('script-terminal-light.svg');

    const boundRow = directoryRow('scripts/launch');
    replaceIconInRow(boundRow, provider, {
      ...manifest,
      fileNames: { ...manifest.fileNames, launch: 'ruby' },
    });
    expect(painted(boundRow)).toBe('ruby.svg');

    const otherRow = directoryRow('docs/launch');
    replaceIconInRow(otherRow, provider, manifest);
    expect(painted(otherRow)).toBe('file.svg');
  });

  it('preserves the existing normalized filename association on native GitHub rows', () => {
    const row = directoryRow('scripts/start  dev');
    replaceIconInRow(row, provider, {
      ...manifest,
      fileNames: { ...manifest.fileNames, 'start dev': 'ruby' },
    });
    expect(painted(row)).toBe('ruby.svg');
  });

  it('does not interpret the repo or slash-containing branch as a directory; refuses mismatched roots', () => {
    const row = directoryRow('deploy');
    replaceIconInRow(row, provider, manifest);
    expect(painted(row)).toBe('file.svg');
    const changed = directoryRow('bin/deploy');
    document
      .querySelector('[data-testid="breadcrumbs-repo-link"]')!
      .setAttribute('href', '/other/project/tree/main');
    replaceIconInRow(changed, provider, manifest);
    expect(painted(changed)).toBe('file.svg');
  });

  it('never promotes a row whose link cannot identify its repo path', () => {
    for (const href of [
      'https://other.invalid/scripts/project/blob/topic/scripts/bin/deploy',
      '/scripts/project/blob/topic/scripts/bin%2Fnot-a-directory/deploy',
      '/scripts/project/blob/topic/scripts/%E0%A4%A/bin/deploy',
      '/scripts/project/blob/topic/scripts/bin/other',
    ]) {
      const row = directoryRow('bin/deploy');
      row.querySelector('a')!.setAttribute('href', href);
      replaceIconInRow(row, provider, manifest);
      expect(painted(row)).toBe('file.svg');
    }
    const row = directoryRow(
      'scripts/start  dev',
      'topic/scripts',
      'start dev'
    );
    replaceIconInRow(row, provider, manifest);
    expect(painted(row)).toBe('file.svg');
  });

  it('uses the full native tree path, not another file with the same basename', () => {
    document.body.innerHTML = ['docs/start  dev', 'scripts/start  dev']
      .map(
        (path) =>
          `<li role="treeitem" id="${path}-item"><div class="PRIVATE_TreeView-item-content"><svg class="octicon-file"></svg><span class="PRIVATE_TreeView-item-content-text">start  dev</span></div></li>`
      )
      .join('');
    const rows = [
      ...document.querySelectorAll<HTMLElement>(
        '.PRIVATE_TreeView-item-content'
      ),
    ];
    for (const row of rows) replaceIconInRow(row, provider, manifest);
    expect(rows.map(painted)).toEqual(['file.svg', 'script-terminal.svg']);
  });

  it('preserves directory, symlink, and submodule handling', () => {
    for (const [type, icon] of [
      ['directory-fill', 'folder'],
      ['symlink-file', 'folder-symlink'],
      ['submodule', 'folder-git'],
    ]) {
      const row = directoryRow('scripts/deploy');
      row.querySelector('svg')!.classList.add(`octicon-file-${type}`);
      replaceIconInRow(row, provider, manifest);
      expect(painted(row)).toBe(`${icon}.svg`);
    }
  });

  it('updates reused directory and TreeGlyph rows when only the repo path changes', async () => {
    const row = directoryRow('bin/deploy');
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="treeglyph-root"><a class="node-item" title="docs/deploy" data-treeglyph-material-type="blob" data-treeglyph-material-filename="deploy"><img class="node-item-icon" data-treeglyph-material-icon></a></div>'
    );
    const companion = document.querySelector<HTMLElement>('#treeglyph-root a')!;
    const crumb = document.querySelector(
      '[data-testid="breadcrumbs-repo-link"]'
    )!;
    const original = crumb.getAttribute('href')!;
    crumb.removeAttribute('href');
    observePage(provider, 'react');
    // The native page observer does not own sidebar slots. The sidebar
    // explicitly starts its own painter in the same extension.
    expect(painted(companion)).toBeUndefined();
    observePage(sidebarProvider(), 'react');
    expect(painted(row)).toBe('file.svg');
    crumb.setAttribute('href', original);
    await waitForObserver();
    expect([painted(row), painted(companion)]).toEqual([
      'script-terminal.svg',
      'file.svg',
    ]);
    row
      .querySelector('a')!
      .setAttribute('href', '/scripts/project/blob/topic/scripts/docs/deploy');
    companion.title = 'scripts/deploy';
    await waitForObserver();
    expect([painted(row), painted(companion)]).toEqual([
      'file.svg',
      'script-terminal.svg',
    ]);
  });
});

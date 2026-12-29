import { expect, it, vi } from 'vitest';
import { observePage, replaceAllIcons } from '../lib/replace-icons';
import github from './github';

const { sendMessage } = vi.hoisted(() => ({
  sendMessage: vi.fn<(request: { iconName: string }) => Promise<string>>(),
}));
vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: {
      getURL: (name: string) => `safari-web-extension://test/${name}`,
      sendMessage,
    },
  },
}));
vi.mock('../icon-list.json', () => ({
  default: {
    file: 'file.svg',
    python: 'python.svg',
    'script-terminal': 'script-terminal.svg',
    'script-terminal-light': 'script-terminal-light.svg',
  },
}));

const waitForPaint = () => new Promise((resolve) => setTimeout(resolve, 0));
const iconUrl = (file: string) => `data:image/svg+xml,${file}`;

it('an icon-pack replay preserves newer Safari row assets without suppressing manual icons', async () => {
  const appearance = document.documentElement.dataset;
  appearance.colorMode = 'dark';
  document.body.innerHTML = `
    <nav data-testid="breadcrumbs">
      <a data-testid="breadcrumbs-repo-link" href="/owner/repo/tree/main">repo</a>
    </nav>
    <div id="fallback" class="react-directory-filename-column">
      <svg class="octicon-file"></svg><a href="/owner/repo/blob/main/bin/run">run</a>
    </div>
    <div id="manual" class="react-directory-filename-column">
      <svg class="octicon-file"></svg><a href="/owner/repo/blob/main/bin/manual-probe">manual-probe</a>
    </div>`;
  const dark = 'script-terminal.svg';
  const light = 'script-terminal-light.svg';
  const provider = github();
  const paint = vi.spyOn(provider, 'replaceIcon');
  sendMessage.mockImplementation(async ({ iconName }) => iconUrl(iconName));
  observePage(provider, 'react', { 'manual-probe': 'script-terminal' });
  await waitForPaint();
  const fallback = document.querySelector('#fallback svg')!;
  const manual = document.querySelector('#manual svg')!;
  const icon = 'data-treeglyph-icons-iconname';
  expect(fallback.getAttribute(icon)).toBe(dark);
  expect(manual.getAttribute(icon)).toBe(dark);

  let finishLight!: (url: string) => void;
  sendMessage.mockReturnValueOnce(
    new Promise((resolve) => {
      finishLight = resolve;
    })
  );
  appearance.colorMode = 'light';
  await waitForPaint();
  expect(fallback.getAttribute(icon)).toBe(dark);
  expect(sendMessage.mock.lastCall?.[0].iconName).toBe(light);

  paint.mockClear();
  replaceAllIcons(provider);
  await waitForPaint();
  finishLight(iconUrl(light));
  await waitForPaint();
  expect(fallback.getAttribute(icon)).toBe(light);
  expect(manual.getAttribute(icon)).toBe(dark);
  expect(paint.mock.calls.map(([target]) => target)).toEqual([
    manual,
    fallback,
  ]);

  // Without a newer pending theme request, the fallback also replays normally.
  paint.mockClear();
  replaceAllIcons(provider);
  await waitForPaint();
  expect(paint.mock.calls.map(([target]) => target)).toEqual([
    fallback,
    manual,
  ]);

  const link = document.querySelector('#fallback a')!;
  const moveRow = (path: string, label: string) => {
    link.setAttribute('href', `/owner/repo/blob/main/${path}`);
    link.textContent = label;
  };
  // The pending choice need not itself be a script fallback. The host can
  // reuse the same SVG for an ordinary path or a recognized extension.
  for (const [path, label, asset] of [
    ['docs/run', 'run', 'file.svg'],
    ['bin/run.py', 'run.py', 'python.svg'],
  ]) {
    let finishLatest!: (url: string) => void;
    sendMessage.mockReturnValueOnce(
      new Promise((resolve) => {
        finishLatest = resolve;
      })
    );
    moveRow(path, label);
    await waitForPaint();
    expect(fallback.getAttribute(icon)).toBe(light);
    expect(sendMessage.mock.lastCall?.[0].iconName).toBe(asset);

    paint.mockClear();
    replaceAllIcons(provider);
    await waitForPaint();
    finishLatest(iconUrl(asset));
    await waitForPaint();
    expect.soft(fallback.getAttribute(icon), path).toBe(asset);
    expect
      .soft(
        paint.mock.calls.map(([target]) => target),
        path
      )
      .toEqual([manual, fallback]);
    expect(manual.getAttribute(icon)).toBe(dark);

    moveRow('bin/run', 'run');
    await waitForPaint();
    expect(fallback.getAttribute(icon)).toBe(light);
  }
});

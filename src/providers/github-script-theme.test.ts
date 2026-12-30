import { expect, it, vi } from 'vitest';
import { observePage } from '../lib/replace-icons';
import github from './github';

vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: { getURL: (name: string) => `chrome-extension://test/${name}` },
  },
}));
vi.mock('../icon-list.json', () => ({
  default: {
    file: 'file.svg',
    python: 'python.svg',
    toml: 'toml.svg',
    // biome-ignore lint/style/useNamingConvention: the manifest names the light asset toml_light.
    toml_light: 'toml_light.svg',
    'script-terminal': 'script-terminal.svg',
    'script-terminal-light': 'script-terminal-light.svg',
  },
}));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const iconName = 'data-treeglyph-icons-iconname';
const repo = '/owner/repo';

function row(id: string, dir: string, name: string) {
  return `<div id="${id}" class="react-directory-filename-column">
    <svg class="octicon-file"></svg><a href="${repo}/blob/main/${dir}/${name}">${name}</a>
  </div>`;
}

it('repaints changed script and ordinary light assets without touching fixed bindings', async () => {
  const scheme = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', (query: string) => {
    expect(query).toBe('(prefers-color-scheme: light)');
    return scheme;
  });
  const switchOs = (light: boolean) => {
    scheme.matches = light;
    scheme.dispatchEvent(new Event('change'));
  };
  const pageMode = document.documentElement.dataset;
  pageMode.colorMode = 'dark';
  document.body.innerHTML = `
    <nav data-testid="breadcrumbs">
      <a data-testid="breadcrumbs-repo-link" href="${repo}/tree/main">repo</a>
    </nav>
    ${row('reserved', 'docs', 'constructor')}
    ${row('fallback', 'scripts', 'deploy-probe')}
    ${row('ordinary', 'cfg', 'app.toml')}
    ${row('rebound', 'cfg', 'rebound.toml')}
    ${row('binding', 'bin', 'explicit-probe')}
    ${row('language', 'scripts', 'code.py')}
    ${row('outside', 'notes', 'deploy-probe')}`;
  const provider = github();
  const paint = vi.spyOn(provider, 'replaceIcon');
  observePage(provider, 'react', {
    'explicit-probe': 'script-terminal',
    'rebound.toml': 'python',
  });
  expect(document.querySelector('#reserved svg')?.getAttribute(iconName)).toBe('file.svg');
  const icon = document.querySelector('#fallback svg')!;
  const ordinary = document.querySelector('#ordinary svg')!;
  expect(ordinary.getAttribute(iconName)).toBe('toml.svg');
  expect(icon.getAttribute(iconName)).toBe('script-terminal.svg');
  expect(document.querySelector('#binding svg')?.getAttribute(iconName)).toBe(
    'script-terminal.svg'
  );
  expect(document.querySelector('#language svg')?.getAttribute(iconName)).toBe(
    'python.svg'
  );
  expect(document.querySelector('#outside svg')?.getAttribute(iconName)).toBe(
    'file.svg'
  );
  paint.mockClear();

  // An OS change cannot override a forced GitHub mode.
  switchOs(true);
  await flush();
  expect(paint).not.toHaveBeenCalled();
  expect(icon.getAttribute(iconName)).toBe('script-terminal.svg');

  pageMode.colorMode = 'light';
  await flush();
  expect(ordinary.getAttribute(iconName)).toBe('toml_light.svg');
  expect(document.querySelector('#rebound svg')?.getAttribute(iconName)).toBe(
    'python.svg'
  );
  expect(icon.getAttribute(iconName)).toBe('script-terminal-light.svg');
  switchOs(false);
  await flush();
  expect(icon.getAttribute(iconName)).toBe('script-terminal-light.svg');

  pageMode.colorMode = 'auto';
  await flush();
  expect(ordinary.getAttribute(iconName)).toBe('toml.svg');
  expect(icon.getAttribute(iconName)).toBe('script-terminal.svg');
  switchOs(true);
  await flush();
  expect(icon.getAttribute(iconName)).toBe('script-terminal-light.svg');

  // A mode change with the same effective appearance does not repaint.
  pageMode.colorMode = 'light';
  await flush();
  expect(paint.mock.calls.map(([target]) => target)).toEqual([
    icon,
    ordinary,
    icon,
    ordinary,
    icon,
    ordinary,
  ]);
  expect(document.querySelector('#binding svg')?.getAttribute(iconName)).toBe(
    'script-terminal.svg'
  );
  vi.unstubAllGlobals();
});

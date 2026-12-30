import { expect, it, vi } from 'vitest';
import { observePage } from '../lib/replace-icons';
import github from './github';

vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: { getURL: (name: string) => `chrome-extension://test/${name}` },
  },
}));

// Use the pinned theme's actual generated manifest and the shipped asset index.
it('keeps expanded light assets in sync, without replacing an explicit folder association', async () => {
  const folder = (id: string, name: string) => `
    <div id="${id}" class="react-directory-filename-column">
      <svg class="octicon-file-directory-open-fill"></svg><a>${name}</a>
    </div>`;
  const asset = (id: string) =>
    document
      .querySelector(`#${id} svg`)
      ?.getAttribute('data-treeglyph-icons-iconname');
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  document.documentElement.dataset.colorMode = 'dark';
  document.body.innerHTML =
    folder('ordinary', 'jinja') + folder('rebound', 'jinja2');
  observePage(github(), 'react', undefined, { jinja2: 'python' });
  expect(asset('ordinary')).toBe('folder-jinja-open.svg');
  expect(asset('rebound')).toBe('folder-python-open.svg');

  document.documentElement.dataset.colorMode = 'light';
  await flush();
  expect.soft(asset('ordinary')).toBe('folder-jinja-open_light.svg');
  expect(asset('rebound')).toBe('folder-python-open.svg');
  document.body.insertAdjacentHTML('beforeend', folder('new-folder', 'JINJA'));
  await flush();
  expect.soft(asset('new-folder')).toBe('folder-jinja-open_light.svg');

  document.documentElement.dataset.colorMode = 'dark';
  await flush();
  expect(asset('ordinary')).toBe('folder-jinja-open.svg');
  expect(asset('new-folder')).toBe('folder-jinja-open.svg');
  expect(asset('rebound')).toBe('folder-python-open.svg');
});

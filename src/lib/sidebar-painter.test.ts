import { expect, it, vi } from 'vitest';
import { getResolvedPageConfig } from './page-config';
import { installSidebarPainter } from './sidebar-painter';

vi.mock('./page-config', () => ({ getResolvedPageConfig: vi.fn() }));
vi.mock('./user-config', () => ({ addConfigChangeListener: vi.fn() }));
vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: { getURL: (name: string) => 'chrome-extension://fixture/' + name },
  },
}));
vi.mock('../icon-list.json', () => ({
  default: {
    'folder-images': 'folder-images.svg',
    'folder-images-open': 'folder-images-open.svg',
  },
}));

it('paints only the enabled sidebar on an otherwise unsupported host, without a second content runtime', async () => {
  document.body.innerHTML =
    '<div class="outside"><img></div><div id="treeglyph-root"><a class="node-item" title="src/components" data-treeglyph-material-expanded="false" data-treeglyph-material-type="tree" data-treeglyph-material-filename="components"><img class="node-item-icon" data-treeglyph-material-icon src="fallback.svg"></a></div>';
  vi.mocked(getResolvedPageConfig).mockResolvedValue({
    enabled: true,
    iconPack: 'react',
    folderBindings: { components: 'images' },
  });
  const scope = globalThis as typeof globalThis & Record<symbol, unknown>;
  installSidebarPainter();
  expect(getResolvedPageConfig).not.toHaveBeenCalled(); // Matching page DOM alone isn't opt-in.
  scope[Symbol.for('treeglyph:sidebar-document')] = document;
  installSidebarPainter();
  installSidebarPainter();
  const img = document.querySelector<HTMLImageElement>('#treeglyph-root img')!;
  await vi.waitFor(() =>
    expect(img.getAttribute('src')).toBe(
      'chrome-extension://fixture/folder-images.svg'
    )
  );
  img.parentElement!.setAttribute('data-treeglyph-material-expanded', 'true');
  await vi.waitFor(() =>
    expect(img.getAttribute('src')).toBe(
      'chrome-extension://fixture/folder-images-open.svg'
    )
  );
  expect(document.querySelector('.outside img')?.hasAttribute('src')).toBe(
    false
  );
  expect(getResolvedPageConfig).toHaveBeenCalledTimes(1);
});

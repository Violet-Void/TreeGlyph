import { beforeEach, describe, expect, it, vi } from 'vitest';
import github, { sidebarProvider } from './github';

describe('GitHub provider', () => {
  const provider = github();

  describe('replaceIcon', () => {
    beforeEach(() => {
      document.body.innerHTML = '';
    });

    it('should set background-image on the original SVG', () => {
      document.body.innerHTML = `
        <svg class="octicon octicon-file" viewBox="0 0 16 16" width="16" height="16">
          <path d="M2 1.75C2..."></path>
        </svg>
      `;
      const svgEl = document.querySelector('svg') as unknown as HTMLElement;
      const newIcon = document.createElement('img');
      newIcon.setAttribute('src', 'chrome-extension://id/typescript.svg');
      newIcon.setAttribute('data-treeglyph-icons', 'icon');
      newIcon.setAttribute(
        'data-treeglyph-icons-iconname',
        'typescript.svg'
      );
      newIcon.setAttribute(
        'data-treeglyph-icons-filename',
        'index.ts'
      );

      provider.replaceIcon(svgEl, newIcon);

      expect(svgEl.style.backgroundImage).toBe(
        'url("chrome-extension://id/typescript.svg")'
      );
      expect(svgEl.style.backgroundSize).toBe('contain');
      expect(svgEl.style.backgroundRepeat).toBe('no-repeat');
      expect(svgEl.style.backgroundPosition).toBe('center center');
    });

    it('should clear SVG inner content (paths)', () => {
      document.body.innerHTML = `
        <svg class="octicon octicon-file" viewBox="0 0 16 16">
          <path d="M2 1.75C2..."></path>
          <path d="M5 3..."></path>
        </svg>
      `;
      const svgEl = document.querySelector('svg') as unknown as HTMLElement;
      const newIcon = document.createElement('img');
      newIcon.setAttribute('src', 'chrome-extension://id/typescript.svg');
      newIcon.setAttribute('data-treeglyph-icons', 'icon');
      newIcon.setAttribute(
        'data-treeglyph-icons-iconname',
        'typescript.svg'
      );
      newIcon.setAttribute(
        'data-treeglyph-icons-filename',
        'index.ts'
      );

      provider.replaceIcon(svgEl, newIcon);

      expect(svgEl.innerHTML).toBe('');
    });

    it('should mark the SVG with extension data attributes', () => {
      document.body.innerHTML = `
        <svg class="octicon octicon-file" viewBox="0 0 16 16">
          <path d="M2 1.75C2..."></path>
        </svg>
      `;
      const svgEl = document.querySelector('svg') as unknown as HTMLElement;
      const newIcon = document.createElement('img');
      newIcon.setAttribute('src', 'chrome-extension://id/folder-src.svg');
      newIcon.setAttribute('data-treeglyph-icons', 'icon');
      newIcon.setAttribute(
        'data-treeglyph-icons-iconname',
        'folder-src.svg'
      );
      newIcon.setAttribute('data-treeglyph-icons-filename', 'src');

      provider.replaceIcon(svgEl, newIcon);

      expect(svgEl.getAttribute('data-treeglyph-icons')).toBe('icon');
      expect(svgEl.getAttribute('data-treeglyph-icons-iconname')).toBe(
        'folder-src.svg'
      );
      expect(svgEl.getAttribute('data-treeglyph-icons-filename')).toBe(
        'src'
      );
    });

    it('should reset display style (in case it was previously hidden)', () => {
      document.body.innerHTML = `
        <svg class="octicon octicon-file" style="display: none;">
          <path d="M2 1.75C2..."></path>
        </svg>
      `;
      const svgEl = document.querySelector('svg') as unknown as HTMLElement;
      const newIcon = document.createElement('img');
      newIcon.setAttribute('src', 'chrome-extension://id/typescript.svg');
      newIcon.setAttribute('data-treeglyph-icons', 'icon');
      newIcon.setAttribute(
        'data-treeglyph-icons-iconname',
        'typescript.svg'
      );
      newIcon.setAttribute(
        'data-treeglyph-icons-filename',
        'index.ts'
      );

      provider.replaceIcon(svgEl, newIcon);

      expect(svgEl.style.display).toBe('');
    });

    it('should update background when called again on same element', () => {
      document.body.innerHTML = `
        <svg class="octicon octicon-file" viewBox="0 0 16 16">
          <path d="M2 1.75C2..."></path>
        </svg>
      `;
      const svgEl = document.querySelector('svg') as unknown as HTMLElement;

      // First call
      const newIcon1 = document.createElement('img');
      newIcon1.setAttribute('src', 'chrome-extension://id/folder-src.svg');
      newIcon1.setAttribute('data-treeglyph-icons', 'icon');
      newIcon1.setAttribute(
        'data-treeglyph-icons-iconname',
        'folder-src.svg'
      );
      newIcon1.setAttribute('data-treeglyph-icons-filename', 'src');
      provider.replaceIcon(svgEl, newIcon1);

      // Second call (simulating expand)
      const newIcon2 = document.createElement('img');
      newIcon2.setAttribute('src', 'chrome-extension://id/folder-src-open.svg');
      newIcon2.setAttribute('data-treeglyph-icons', 'icon');
      newIcon2.setAttribute(
        'data-treeglyph-icons-iconname',
        'folder-src-open.svg'
      );
      newIcon2.setAttribute('data-treeglyph-icons-filename', 'src');
      provider.replaceIcon(svgEl, newIcon2);

      expect(svgEl.style.backgroundImage).toBe(
        'url("chrome-extension://id/folder-src-open.svg")'
      );
      expect(svgEl.getAttribute('data-treeglyph-icons-iconname')).toBe(
        'folder-src-open.svg'
      );
    });

    it('should copy fgColor class to adjacent link', () => {
      document.body.innerHTML = `
        <div>
          <span>
            <svg class="octicon octicon-file-added fgColor-done" viewBox="0 0 16 16">
              <path d="M2..."></path>
            </svg>
          </span>
          <span><a href="#">file.ts</a></span>
        </div>
      `;
      const svgEl = document.querySelector('svg') as unknown as HTMLElement;
      const newIcon = document.createElement('img');
      newIcon.setAttribute('src', 'chrome-extension://id/typescript.svg');
      newIcon.setAttribute('data-treeglyph-icons', 'icon');
      newIcon.setAttribute(
        'data-treeglyph-icons-iconname',
        'typescript.svg'
      );
      newIcon.setAttribute('data-treeglyph-icons-filename', 'file.ts');

      provider.replaceIcon(svgEl, newIcon);

      const link = document.querySelector('a') as HTMLElement;
      expect(link.classList.contains('fgColor-done')).toBe(true);
    });

    it('should not copy fgColor-muted class to adjacent link', () => {
      document.body.innerHTML = `
        <div>
          <span>
            <svg class="octicon octicon-file fgColor-muted" viewBox="0 0 16 16">
              <path d="M2..."></path>
            </svg>
          </span>
          <span><a href="#">file.ts</a></span>
        </div>
      `;
      const svgEl = document.querySelector('svg') as unknown as HTMLElement;
      const newIcon = document.createElement('img');
      newIcon.setAttribute('src', 'chrome-extension://id/typescript.svg');
      newIcon.setAttribute('data-treeglyph-icons', 'icon');
      newIcon.setAttribute(
        'data-treeglyph-icons-iconname',
        'typescript.svg'
      );
      newIcon.setAttribute('data-treeglyph-icons-filename', 'file.ts');

      provider.replaceIcon(svgEl, newIcon);

      const link = document.querySelector('a') as HTMLElement;
      expect(link.classList.contains('fgColor-muted')).toBe(false);
    });

    it('should not add elements to the DOM (background approach only)', () => {
      document.body.innerHTML = `
        <div class="container">
          <svg class="octicon octicon-file" viewBox="0 0 16 16">
            <path d="M2 1.75C2..."></path>
          </svg>
        </div>
      `;
      const container = document.querySelector('.container') as HTMLElement;
      const svgEl = document.querySelector('svg') as unknown as HTMLElement;
      const newIcon = document.createElement('img');
      newIcon.setAttribute('src', 'chrome-extension://id/typescript.svg');
      newIcon.setAttribute('data-treeglyph-icons', 'icon');
      newIcon.setAttribute(
        'data-treeglyph-icons-iconname',
        'typescript.svg'
      );
      newIcon.setAttribute(
        'data-treeglyph-icons-filename',
        'index.ts'
      );

      provider.replaceIcon(svgEl, newIcon);

      // Should only have the original SVG, no img element added
      expect(container.querySelectorAll('img').length).toBe(0);
      expect(container.querySelectorAll('svg').length).toBe(1);
    });
  });

  describe('getIsDirectory', () => {
    it('should detect directory from aria-label', () => {
      document.body.innerHTML =
        '<svg aria-label="Directory" class="octicon"></svg>';
      const icon = document.querySelector('svg') as unknown as HTMLElement;
      expect(provider.getIsDirectory({ row: document.body, icon })).toBe(true);
    });

    it('should detect directory from octicon-file-directory-fill class', () => {
      document.body.innerHTML =
        '<svg class="octicon octicon-file-directory-fill"></svg>';
      const icon = document.querySelector('svg') as unknown as HTMLElement;
      expect(provider.getIsDirectory({ row: document.body, icon })).toBe(true);
    });

    it('should detect directory from octicon-file-directory-open-fill class', () => {
      document.body.innerHTML =
        '<svg class="octicon octicon-file-directory-open-fill"></svg>';
      const icon = document.querySelector('svg') as unknown as HTMLElement;
      expect(provider.getIsDirectory({ row: document.body, icon })).toBe(true);
    });

    it('should return false for file icons', () => {
      document.body.innerHTML = '<svg class="octicon octicon-file"></svg>';
      const icon = document.querySelector('svg') as unknown as HTMLElement;
      expect(provider.getIsDirectory({ row: document.body, icon })).toBe(false);
    });
  });

  describe('getIsExpanded', () => {
    it('should return true for open directory icon', () => {
      document.body.innerHTML =
        '<svg class="octicon octicon-file-directory-open-fill"></svg>';
      const icon = document.querySelector('svg') as unknown as HTMLElement;
      expect(provider.getIsExpanded!({ row: document.body, icon })).toBe(true);
    });

    it('should return false for closed directory icon', () => {
      document.body.innerHTML =
        '<svg class="octicon octicon-file-directory-fill"></svg>';
      const icon = document.querySelector('svg') as unknown as HTMLElement;
      expect(provider.getIsExpanded!({ row: document.body, icon })).toBe(false);
    });
  });

  describe('getIsSubmodule', () => {
    it('should detect submodule from class', () => {
      document.body.innerHTML =
        '<svg class="octicon octicon-file-submodule"></svg>';
      const icon = document.querySelector('svg') as unknown as HTMLElement;
      expect(provider.getIsSubmodule({ row: document.body, icon })).toBe(true);
    });
  });

  describe('transformFileName', () => {
    it('should strip submodule SHA from filename', () => {
      const row = document.createElement('div');
      const icon = document.createElement('svg');
      expect(provider.transformFileName(row, icon, 'my-module @ abc1234')).toBe(
        'my-module'
      );
    });

    it('should transform Source code archive names', () => {
      const row = document.createElement('div');
      row.classList.add('Box-row');
      const icon = document.createElement('svg');
      expect(provider.transformFileName(row, icon, 'Source code (zip)')).toBe(
        'Source code.zip'
      );
    });

    it('should pass through normal filenames', () => {
      const row = document.createElement('div');
      const icon = document.createElement('svg');
      expect(provider.transformFileName(row, icon, 'index.ts')).toBe(
        'index.ts'
      );
    });
  });
});

describe('TreeGlyph sidebar icon slots', () => {
  const provider = sidebarProvider();

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('discovers only opted-in TreeGlyph rows', () => {
    document.body.innerHTML = `
      <div id="treeglyph-root">
        <a class="node-item" data-treeglyph-material-filename="src" data-treeglyph-material-type="tree" data-treeglyph-material-expanded="false">
          <img class="node-item-icon" data-treeglyph-material-icon="true" src="fallback.svg" />
        </a>
        <a class="node-item"><img class="node-item-icon" src="fallback.svg" /></a>
      </div>
    `;
    const rows = document.querySelectorAll(
      '#treeglyph-root .node-item[data-treeglyph-material-filename]'
    );
    expect(rows).toHaveLength(1);
    const row = rows[0] as HTMLElement;
    expect(row.matches(provider.selectors.row)).toBe(true);
    expect(row.querySelector(provider.selectors.icon)?.tagName).toBe('IMG');
    expect(provider.getIsDirectory({ row, icon: row.querySelector('img')! })).toBe(true);
    expect(provider.getIsExpanded!({ row, icon: row.querySelector('img')! })).toBe(false);
  });

  it('replaces TreeGlyph images without removing React-owned elements', () => {
    document.body.innerHTML = `
      <a class="node-item" data-treeglyph-material-filename="index.ts">
        <button aria-label="More actions">Menu</button>
        <img class="node-item-icon" data-treeglyph-material-icon="true" src="fallback.svg" />
      </a>
    `;
    const row = document.querySelector('a')!;
    const icon = row.querySelector('img')!;
    const next = document.createElement('img');
    next.src = 'chrome-extension://material/typescript.svg';
    next.setAttribute('data-treeglyph-icons-iconname', 'typescript.svg');
    next.setAttribute('data-treeglyph-icons-filename', 'index.ts');
    provider.replaceIcon(icon, next);
    expect(row.querySelector('img')).toBe(icon);
    expect(icon.getAttribute('src')).toBe('chrome-extension://material/typescript.svg');
    expect(icon.getAttribute('data-treeglyph-icons-iconname')).toBe('typescript.svg');
    expect(row.querySelector('button')?.textContent).toBe('Menu');
  });

  it('refreshes a reused Material row when its Git symlink marker changes, without reclassifying native rows', async () => {
    document.body.innerHTML = '<div id="treeglyph-root"><a class="node-item" data-treeglyph-material-filename="link.py"><img data-treeglyph-material-icon="true"></a></div>';
    const row = document.querySelector('a')!;
    const icon = row.querySelector('img')!;
    const callback = vi.fn();
    provider.onAdd(row, callback);
    for (const linked of [true, false]) {
      icon.setAttribute('data-treeglyph-icons', 'icon');
      if (linked) row.dataset.treeglyphMaterialSymlink = 'true';
      else delete row.dataset.treeglyphMaterialSymlink;
      await Promise.resolve();
      expect(callback).toHaveBeenCalledOnce();
      callback.mockClear();
      expect(icon.hasAttribute('data-treeglyph-icons')).toBe(false);
      expect(provider.getIsSymlink({ row, icon })).toBe(linked);
      expect(github().getIsSymlink({ row, icon })).toBe(false);
    }
  });

  it('reprocesses an icon when TreeGlyph expands the folder', async () => {
    document.body.innerHTML = `
      <a data-treeglyph-material-filename="src" data-treeglyph-material-type="tree"
         data-treeglyph-material-expanded="false">
        <img class="node-item-icon" data-treeglyph-material-icon="true"
             data-treeglyph-icons="icon" src="folder.svg" />
      </a>
    `;
    const row = document.querySelector('a')!;
    const callback = vi.fn();
    provider.onAdd(row, callback);
    row.setAttribute('data-treeglyph-material-expanded', 'true');
    await Promise.resolve();
    expect(callback).toHaveBeenCalledOnce();
    expect(row.querySelector('img')?.hasAttribute('data-treeglyph-icons')).toBe(false);
    expect(provider.getIsExpanded!({ row, icon: row.querySelector('img')! })).toBe(true);
  });
});

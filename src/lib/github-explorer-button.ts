import type { Provider } from '../models';
import {
  type ExplorerBinding,
  explorerDomain,
  isExplorerBinding,
} from './explorer-binding';

const buttons = new WeakMap<HTMLElement, HTMLButtonElement>();

// Only the native repository listing and code sidebar are editable here. A
// release asset, pull-request diff or another application tree is not a file.
function targetFor(
  row: HTMLElement,
  provider: Provider
): ExplorerBinding | null {
  const page = window.location;
  if (
    page.origin !== `https://${explorerDomain}` ||
    !/^\/[^/]+\/[^/]+(?:\/?$|\/(?:tree|blob)\/.+)/.test(page.pathname)
  )
    return null;
  const listing = row.matches('.react-directory-filename-column');
  const sidebar =
    row.matches(
      '.PRIVATE_TreeView-item-content, file-tree .ActionList-content'
    ) &&
    row.closest('[role=treeitem]') &&
    row.closest('[role=tree],file-tree');
  if (!listing && !sidebar) return null;
  // Don't splice a button inside a host-owned link or button. Row layouts
  // without a separate action surface keep their native navigation intact.
  if (row.closest('a,button,[role=button],[role=link],[contenteditable=true]'))
    return null;
  const icon = row.querySelector<HTMLElement>(provider.selectors.icon);
  if (
    !icon ||
    provider.getIsSubmodule({ row, icon }) ||
    provider.getIsSymlink({ row, icon }) ||
    provider.customMappings?.some((mapping) => mapping.match({ row, icon }))
  )
    return null;
  const name = row
    .querySelector(provider.selectors.filename)
    ?.textContent?.split('/')
    .pop();
  const kind = provider.getIsDirectory({ row, icon }) ? 'folder' : 'file';
  const target = { kind, name };
  if (!isExplorerBinding(target) || name !== name?.replace(/\s+/g, ' '))
    return null;
  const link = row.querySelector<HTMLAnchorElement>('a[href]');
  if (!link) return sidebar ? target : null;
  const parts = page.pathname.split('/');
  const url = new URL(link.href);
  if (
    url.origin !== page.origin ||
    !url.pathname.startsWith(
      `/${parts[1]}/${parts[2]}/${kind === 'folder' ? 'tree' : 'blob'}/`
    )
  )
    return null;
  try {
    return decodeURIComponent(url.pathname.split('/').pop() ?? '') === name
      ? target
      : null;
  } catch {
    return null;
  }
}

export function attachExplorerButton(row: HTMLElement, provider: Provider) {
  const target = targetFor(row, provider);
  let button = buttons.get(row);
  if (!target) {
    button?.remove();
    buttons.delete(row);
    return;
  }
  if (!button) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'treeglyph-pick-binding';
    control.textContent = '🎨';
    control.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!event.isTrusted || !row.isConnected) return;
      const current = targetFor(row, provider);
      if (!current) return;
      try {
        const { default: Browser } = await import('webextension-polyfill');
        await Browser.runtime.sendMessage({
          cmd: 'openExplorerIconPicker',
          target: current,
        });
      } catch {
        control.title =
          'Could not open the picker. Reload this page and try again.';
        control.setAttribute('aria-label', control.title);
      }
    });
    const keepActivationHere = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
    };
    control.addEventListener('keydown', keepActivationHere);
    control.addEventListener('keyup', keepActivationHere);
    button = control;
    buttons.set(row, button);
  }
  const label = `Choose icon for ${target.kind} ${target.name}`;
  if (button.title !== label) {
    button.title = label;
    button.setAttribute('aria-label', label);
  }
  if (button.parentElement !== row) row.append(button);
}

import {
  generateManifest,
  IconAssociations,
  IconPackValue,
} from 'material-icon-theme';
import { Provider } from '../models';
import {
  refreshScriptPathTheme,
  replaceIconInRow,
  replayRenderedIcon,
} from './replace-icon';

export const observePage = (
  gitProvider: Provider,
  iconPack: IconPackValue,
  fileBindings?: IconAssociations,
  folderBindings?: IconAssociations
): void => {
  const manifest = generateManifest({
    activeIconPack: iconPack || undefined,
    files: { associations: fileBindings },
    folders: { associations: folderBindings },
  });
  let pathContext = gitProvider.filePaths?.context() ?? null;
  const rowsWithAddHandler = new WeakSet<Element>();

  const replaceRow = (row: Element) => {
    const callback = () =>
      replaceIconInRow(row as HTMLElement, gitProvider, manifest, pathContext);

    callback();

    if (!rowsWithAddHandler.has(row)) {
      rowsWithAddHandler.add(row);
      gitProvider.onAdd(row as HTMLElement, callback);
    }
  };

  const processNode = (node: Node) => {
    if (!(node instanceof Element)) return;
    if (node.hasAttribute('data-treeglyph-icons')) return;

    const closestRow = node.closest(gitProvider.selectors.row);
    if (closestRow) {
      replaceRow(closestRow);
    }

    node.querySelectorAll(gitProvider.selectors.row).forEach(replaceRow);
  };

  document.querySelectorAll(gitProvider.selectors.row).forEach(replaceRow);

  const observer = new MutationObserver((mutations) => {
    const nextContext = gitProvider.filePaths?.context() ?? null;
    if (pathContext !== nextContext) {
      pathContext = nextContext;
      document.querySelectorAll(gitProvider.selectors.row).forEach(replaceRow);
    }

    for (const mutation of mutations) {
      if (mutation.type === 'attributes') {
        processNode(mutation.target);
      }

      for (const node of mutation.addedNodes) {
        processNode(node);
      }
    }
  });

  observer.observe(document.documentElement ?? document, {
    attributeFilter: gitProvider.filePaths
      ? [
          'class',
          'id',
          'role',
          'href',
          'title',
          'data-treeglyph-material-filename',
          'data-treeglyph-material-type',
          'data-treeglyph-material-expanded',
        ]
      : ['class', 'id', 'role'],
    attributes: true,
    childList: true,
    subtree: true,
  });
  gitProvider.filePaths?.watchTheme?.(() =>
    refreshScriptPathTheme(gitProvider, manifest, pathContext)
  );
};

export const replaceAllIcons = (
  provider: Provider,
  scope: 'native' | 'sidebar' = 'native'
) => {
  document
    .querySelectorAll('[data-treeglyph-icons-iconname]')
    .forEach((iconEl) => {
      if (Boolean(iconEl.closest('#treeglyph-root')) !== (scope === 'sidebar'))
        return;
      const iconName = iconEl.getAttribute('data-treeglyph-icons-iconname');
      const fileName =
        iconEl.getAttribute('data-treeglyph-icons-filename') ?? '';
      if (iconName)
        replayRenderedIcon(iconEl as HTMLElement, iconName, fileName, provider);
    });
};

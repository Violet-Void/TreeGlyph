import { sidebarProvider } from '../providers/github';
import { getResolvedPageConfig } from './page-config';
import { observePage, replaceAllIcons } from './replace-icons';
import { addConfigChangeListener } from './user-config';

// Both modules run in this extension's isolated world. A DOM attribute alone
// cannot start the sidebar painter. Script order can vary on a custom host.
const install = Symbol.for('treeglyph:paint-sidebar');
const requested = Symbol.for('treeglyph:sidebar-document');
type Scope = typeof globalThis & {
  [install]?: () => void;
  [requested]?: Document;
};
export function installSidebarPainter() {
  const scope = globalThis as Scope;
  if (!scope[install]) {
    let started: Document | undefined;
    scope[install] = () => {
      if (scope[requested] !== document || started === document) return;
      started = document;
      void getResolvedPageConfig()
        .then((settings) => {
          if (!settings.enabled) return;
          const provider = sidebarProvider();
          observePage(
            provider,
            settings.iconPack,
            settings.fileBindings,
            settings.folderBindings
          );
          addConfigChangeListener('iconPack', () =>
            replaceAllIcons(provider, 'sidebar')
          );
        })
        .catch(() => {
          started = undefined;
        });
    };
  }
  scope[install]();
}

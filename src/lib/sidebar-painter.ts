import { sidebarProvider } from '../providers/github';
import { getResolvedPageConfig } from './page-config';
import { observePage, replaceAllIcons } from './replace-icons';
import { addConfigChangeListener } from './user-config';

// Both modules run in this extension's isolated world. A DOM attribute alone
// cannot start the sidebar painter. Script order can vary on a custom host.
const install = Symbol.for('treeglyph:paint-sidebar');
const requested = Symbol.for('treeglyph:sidebar-document');
type Scope = typeof globalThis & {
  [install]?: (explicit?: boolean) => void;
  [requested]?: Document;
};
export function installSidebarPainter(explicit = false) {
  const scope = globalThis as Scope;
  scope[install] ??= createPainter(scope);
  scope[install](explicit);
}

function createPainter(scope: Scope) {
  let phase: 'idle' | 'pending' | 'disabled' | 'active' = 'idle';
  let queued: 'ready' | 'explicit' | undefined;
  let current: Document | undefined;

  function ensure(explicit = false) {
    if (scope[requested] !== document) return;
    if (current !== document) {
      current = document;
      phase = 'idle';
      queued = undefined;
    }
    if (phase === 'active' || (phase === 'disabled' && !explicit)) return;
    if (phase === 'pending') {
      if (explicit) queued = 'explicit';
      else queued ??= 'ready';
      return;
    }
    phase = 'pending';
    const target = document;
    // At most one extra attempt, and only when a recovery signal arrived
    // during the failed read. A persistent failure cannot retry on its own.
    const finish = (result: 'idle' | 'disabled' | 'active') => {
      if (current !== target) return;
      phase = result;
      const next = queued;
      queued = undefined;
      if (next) ensure(next === 'explicit');
    };
    void getResolvedPageConfig()
      .then((settings) => {
        if (current !== target || target !== document) return;
        if (!settings.enabled) return finish('disabled');
        const provider = sidebarProvider(settings.fileBindings);
        observePage(
          provider,
          settings.iconPack,
          settings.fileBindings,
          settings.folderBindings
        );
        addConfigChangeListener('iconPack', () =>
          replaceAllIcons(provider, 'sidebar')
        );
        finish('active');
      })
      .catch(() => finish('idle'));
  }
  return ensure;
}

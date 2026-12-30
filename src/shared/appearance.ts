// Shared between both React runtimes without importing either of them.
// Subscribe before reading: a late storage read must never undo a newer choice.
export type Appearance = 'dark' | 'light' | 'system';
export const appearanceKey = 'treeglyphAppearance';
export const appearanceOptions = ['dark', 'light', 'system'] as const;
export function isAppearance(value: unknown): value is Appearance {
  return value === 'dark' || value === 'light' || value === 'system';
}
type Change = Record<string, { newValue?: unknown }>;
type Listener = (changes: Change, area: string) => void;
interface Store {
  sync: {
    get(key: string): Promise<Record<string, unknown>>;
    set(values: Record<string, string>): Promise<unknown>;
  };
  onChanged: {
    addListener(listener: Listener): void;
    removeListener(listener: Listener): void;
  };
}

export function createAppearanceStore(
  getStorage: () => Store,
  fallback: Appearance = 'dark'
) {
  let current = fallback;
  let revision = 0;
  const subscribers = new Set<() => void>();
  const update = (value: unknown) => {
    const next = isAppearance(value) ? value : fallback;
    if (next !== current) {
      current = next;
      for (const notify of subscribers) notify();
    }
  };
  const changed: Listener = (changes, area) => {
    if (area === 'sync' && appearanceKey in changes) {
      ++revision;
      update(changes[appearanceKey].newValue);
    }
  };
  return {
    snapshot: () => current,
    subscribe(notify: () => void) {
      subscribers.add(notify);
      if (subscribers.size === 1) {
        const storage = getStorage();
        const started = ++revision;
        storage.onChanged.addListener(changed);
        void storage.sync.get(appearanceKey).then(
          (values) => {
            if (revision === started) update(values[appearanceKey]);
          },
          () => {
            /* Keep the fallback; a later storage event remains authoritative. */
          }
        );
      }
      return () => {
        subscribers.delete(notify);
        if (!subscribers.size) {
          ++revision;
          getStorage().onChanged.removeListener(changed);
        }
      };
    },
    set: (value: Appearance) =>
      getStorage().sync.set({ [appearanceKey]: value }),
  };
}

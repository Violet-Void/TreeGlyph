// Shared between both React runtimes without importing either of them.
// Subscribe before reading: a late storage read must never undo a newer choice.
export const appearanceLabels = {
  dark: 'Dark',
  'dark-void': 'Void',
  light: 'Light',
  'light-snow': 'Snow',
  'light-paper': 'Paper',
  system: 'Follow system',
} as const;
export type Appearance = keyof typeof appearanceLabels;
export const appearanceKey = 'treeglyphAppearance';
export const appearanceOptions = Object.keys(appearanceLabels) as Appearance[];
export function isAppearance(value: unknown): value is Appearance {
  return appearanceOptions.some((key) => key === value);
}
// A migrated, device-local value is deliberately a *fallback*. A migration
// racing an explicit sync write therefore cannot overwrite the user's choice.
export const previousAppearanceKey = 'treeglyphPreviousAppearance';
type Change = Record<string, { newValue?: unknown }>;
type Listener = (changes: Change, area: string) => void;
interface Area {
  get(key: string): Promise<Record<string, unknown>>;
  set(values: Record<string, string>): Promise<unknown>;
}
interface Store {
  sync: Area;
  local: Area;
  onChanged: {
    addListener(listener: Listener): void;
    removeListener(listener: Listener): void;
  };
}
interface Slot {
  revision: number;
  value?: Appearance;
}

export function createAppearanceStore(
  getStorage: () => Store,
  previousPageMode?: Appearance
) {
  const explicit: Slot = { revision: 0 };
  const migrated: Slot = { revision: 0 };
  let current = previousPageMode ?? 'dark';
  let nextWrite = 0;
  let latestSuccess = 0;
  // Unlike slot.revision (which also invalidates stale reads), this generation
  // changes only for authoritative sync events or a subscription teardown.
  let authority = 0;
  const subscribers = new Set<() => void>();
  const assign = (slot: Slot, value: unknown) => {
    slot.value = isAppearance(value) ? value : undefined;
    const next = explicit.value ?? migrated.value ?? previousPageMode ?? 'dark';
    if (next !== current) {
      current = next;
      for (const notify of subscribers) notify();
    }
  };
  const changed: Listener = (changes, area) => {
    const [slot, key] =
      area === 'sync'
        ? ([explicit, appearanceKey] as const)
        : ([migrated, previousAppearanceKey] as const);
    if ((area === 'sync' || area === 'local') && key in changes) {
      ++slot.revision;
      if (slot === explicit) ++authority;
      assign(slot, changes[key].newValue);
    }
  };
  const read = async (slot: Slot, area: Area, key: string) => {
    const revision = slot.revision;
    // A cold read may fail transiently. Retry once, only while this
    // subscription still owns the slot and no change event superseded it.
    for (
      let attempt = 0;
      attempt < 2 && slot.revision === revision;
      ++attempt
    ) {
      try {
        const values = await area.get(key);
        if (slot.revision !== revision) return false;
        assign(slot, values[key]);
        return true;
      } catch {
        // A persistent failure leaves the fallback and the event listener in place.
      }
    }
    return false;
  };
  return {
    snapshot: () => current,
    subscribe(notify: () => void) {
      subscribers.add(notify);
      if (subscribers.size === 1) {
        const storage = getStorage();
        const started = [explicit.revision, migrated.revision];
        storage.onChanged.addListener(changed);
        void Promise.all([
          read(explicit, storage.sync, appearanceKey),
          read(migrated, storage.local, previousAppearanceKey),
        ])
          .then(async ([gotExplicit, gotPrevious]) => {
            if (
              previousPageMode &&
              gotExplicit &&
              gotPrevious &&
              started[0] === explicit.revision &&
              started[1] === migrated.revision &&
              !explicit.value &&
              !migrated.value
            ) {
              // Only an extension-owned page can supply previousPageMode. Never
              // promote this device's old localStorage choice to the synced key.
              await storage.local.set({
                [previousAppearanceKey]: previousPageMode,
              });
            }
          })
          .catch(() => {
            /* Preserve local fallback if migration itself fails. */
          });
      }
      return () => {
        subscribers.delete(notify);
        if (!subscribers.size) {
          ++authority;
          ++explicit.revision;
          ++migrated.revision;
          getStorage().onChanged.removeListener(changed);
        }
      };
    },
    async set(value: Appearance) {
      const write = ++nextWrite;
      const before = authority;
      await getStorage().sync.set({ [appearanceKey]: value });
      // A newer *attempt* may fail. Only a newer confirmed success or an
      // authoritative change can supersede this no-event acknowledgement.
      if (write > latestSuccess && before === authority) {
        latestSuccess = write;
        ++explicit.revision;
        assign(explicit, value);
      }
    },
  };
}

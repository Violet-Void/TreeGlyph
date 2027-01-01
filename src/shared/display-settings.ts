// Display preferences are shared by the Options/popup runtime and the
// independently bundled sidebar. Keep React and browser globals at the edges.
export const iconSizeLabels = {
  sm: 'Small',
  md: 'Medium',
  lg: 'Large',
  xl: 'Extra Large',
} as const;
export type IconSize = keyof typeof iconSizeLabels;
export const iconSizes = Object.keys(iconSizeLabels) as IconSize[];
export const displayDefaults = {
  extEnabled: true,
  iconSize: 'md',
  iconPack: 'react',
} as const;
export const displaySettings = ['extEnabled', 'iconSize', 'iconPack'] as const;
export type DisplaySetting = (typeof displaySettings)[number];

export function packLabel(value: string) {
  if (!value) return 'Theme default';
  return value
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

type Values = Record<string, unknown>;
type Changed = (
  changes: Record<string, { newValue?: unknown }>,
  area: string
) => void;
type DisplayStorage = {
  sync: { get(keys: string[]): Promise<Values> };
  onChanged: {
    addListener(fn: Changed): void;
    removeListener(fn: Changed): void;
  };
};

export function watchDisplaySettings(
  storage: DisplayStorage,
  domain: string,
  notify: (values: Values | null) => void
) {
  const keys = new Set(
    displaySettings.flatMap((field) => [
      `${domain}:${field}`,
      `default:${field}`,
    ])
  );
  let active = true;
  let state: 'reading' | 'failed' | 'ready' = 'reading';
  let values: Values = {};
  // Subscribe first: an update (including removal) racing the initial read wins.
  const changed: Changed = (changes, area) => {
    if (!active || area !== 'sync') return;
    const patch = Object.fromEntries(
      Object.entries(changes)
        .filter(([key]) => keys.has(key))
        .map(([key, change]) => [key, change.newValue])
    );
    if (!Object.keys(patch).length) return;
    if (state === 'failed') {
      // The event describes a committed change, not the untouched preferences.
      // Recover the complete current snapshot before enabling the controls.
      read();
    } else {
      values = { ...values, ...patch };
      if (state === 'ready') notify(values);
    }
  };
  function read() {
    state = 'reading';
    values = {}; // Only changes racing this read may override its snapshot.
    storage.sync.get([...keys]).then(
      (stored) => {
        if (!active) return;
        state = 'ready';
        values = { ...stored, ...values };
        notify(values);
      },
      () => {
        if (!active) return;
        // A change during a failed read earns one reread for the whole batch.
        // Without fresh changes, stop and leave the manual Retry available.
        if (Object.keys(values).length) read();
        else {
          state = 'failed';
          notify(null);
        }
      }
    );
  }
  storage.onChanged.addListener(changed);
  read();
  return () => {
    active = false;
    storage.onChanged.removeListener(changed);
  };
}

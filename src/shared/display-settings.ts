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
  let loaded = false;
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
    values = { ...values, ...patch };
    if (loaded) notify(values);
  };
  storage.onChanged.addListener(changed);
  storage.sync.get([...keys]).then(
    (stored) => {
      if (!active) return;
      loaded = true;
      values = { ...stored, ...values };
      notify(values);
    },
    () => {
      if (active) notify(null);
    }
  );
  return () => {
    active = false;
    storage.onChanged.removeListener(changed);
  };
}

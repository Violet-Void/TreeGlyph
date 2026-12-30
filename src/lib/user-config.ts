import { IconAssociations, IconPackValue } from 'material-icon-theme';
import Browser from 'webextension-polyfill';
import { IconSize } from './icon-sizes';

export type UserConfig = {
  iconPack: IconPackValue;
  iconSize: IconSize;
  extEnabled: boolean;
  fileIconBindings?: IconAssociations;
  folderIconBindings?: IconAssociations;
};

export const displaySettings = [
  'extEnabled',
  'iconSize',
  'iconPack',
] as const satisfies readonly (keyof UserConfig)[];
export type DisplaySetting = (typeof displaySettings)[number];

export const hardDefaults: UserConfig = {
  iconPack: 'react',
  iconSize: 'md',
  extEnabled: true,
  fileIconBindings: {},
  folderIconBindings: {},
};

type ConfigValueType<T extends keyof UserConfig> = UserConfig[T];

export const getConfig = async <T extends keyof UserConfig>(
  configName: T,
  domain = window.location.hostname,
  useDefault = true
): Promise<ConfigValueType<T>> => {
  const keys = {
    [`${domain !== 'default' ? domain : 'SKIP'}:${configName}`]: null,
    [`default:${configName}`]: hardDefaults[configName],
  };

  const result = await Browser.storage.sync.get(keys);
  const domainSpecificValue = result[`${domain}:${configName}`];
  const defaultValue = result[`default:${configName}`];

  return (domainSpecificValue ??
    (useDefault ? defaultValue : null)) as ConfigValueType<T>;
};

export const setConfig = <T extends keyof UserConfig>(
  configName: T,
  value: ConfigValueType<T>,
  domain = window.location.hostname
) =>
  Browser.storage.sync.set({
    [`${domain}:${configName}`]: value,
  });

// Submit all display removals as one storage operation at reset time; a new
// edit must not be erased by the continuation of an older, partial reset.
export const clearDisplayOverrides = (domain: string) =>
  Browser.storage.sync.remove(displaySettings.map((key) => `${domain}:${key}`));

export const clearConfig = (
  configName: keyof UserConfig,
  domain = window.location.hostname
) => {
  const key = `${domain}:${configName}`;
  if (configName === 'fileIconBindings' || configName === 'folderIconBindings')
    return withBindingLock(configName, domain, () =>
      Browser.storage.sync.remove([key, seedKey(key)])
    );
  return Browser.storage.sync.remove(key);
};

export const addConfigChangeListener = (
  configName: keyof UserConfig,
  handler: Function,
  domain = window.location.hostname
) =>
  Browser.storage.onChanged.addListener(
    (changes) =>
      changes[`${domain}:${configName}`]?.newValue !== undefined &&
      handler(changes[`${domain}:${configName}`]?.newValue)
  );

export type BindingConfig = 'fileIconBindings' | 'folderIconBindings';

const withBindingLock = <T>(
  config: BindingConfig,
  domain: string,
  run: () => Promise<T>
) => navigator.locks.request(`treeglyph:${domain}:${config}`, run);

type BindingSeed = { name: string; peerFingerprint: string };
const seedKey = (key: string) => `${key}:inherited-seed`;

const hasBinding = (bindings: IconAssociations, name: string) =>
  Object.keys(bindings).some((candidate) => candidate.toLowerCase() === name);

async function fingerprintPeers(bindings: IconAssociations, name: string) {
  // Storage may reorder object keys, so compare the copied peer entries by key.
  const entries = Object.entries(bindings)
    .filter(([candidate]) => candidate.toLowerCase() !== name)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const bytes = new TextEncoder().encode(JSON.stringify(entries));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(
    ''
  );
}

async function readBindingState(config: BindingConfig, domain: string) {
  const key = `${domain}:${config}`;
  const defaultKey = `default:${config}`;
  const originKey = seedKey(key);
  const values = await Browser.storage.sync.get(
    key === defaultKey ? [key, originKey] : [key, defaultKey, originKey]
  );
  const own = (values[key] as IconAssociations | undefined) ?? null;
  const marker = values[originKey] as BindingSeed | undefined;
  const seed =
    own &&
    typeof marker?.name === 'string' &&
    typeof marker.peerFingerprint === 'string' &&
    hasBinding(own, marker.name) &&
    marker.peerFingerprint === (await fingerprintPeers(own, marker.name))
      ? marker
      : null;
  return {
    own,
    defaults: (values[defaultKey] as IconAssociations | undefined) ?? {},
    seed,
    hasMarker: marker != null,
  };
}

export async function readBindingMaps(config: BindingConfig, domain: string) {
  const { own, defaults, seed } = await readBindingState(config, domain);
  return { own, defaults, seed };
}

type BindingEdit = { bindings: IconAssociations; seedFor?: string };

// A null result removes the domain override; undefined leaves storage alone.
export function updateBindingMap(
  config: BindingConfig,
  domain: string,
  update: (
    maps: Awaited<ReturnType<typeof readBindingMaps>>
  ) => BindingEdit | null | undefined | Promise<BindingEdit | null | undefined>
) {
  return withBindingLock(config, domain, async () => {
    const current = await readBindingState(config, domain);
    const next = await update(current);
    if (next === undefined) return;
    const key = `${domain}:${config}`;
    const originKey = seedKey(key);
    if (next === null) {
      await Browser.storage.sync.remove([key, originKey]);
      return;
    }
    const name =
      current.seed?.name ?? (current.own === null ? next.seedFor : undefined);
    const peerFingerprint =
      name && hasBinding(next.bindings, name)
        ? await fingerprintPeers(next.bindings, name)
        : null;
    // Keep lineage only until a different binding changes. Commit the marker
    // and map together; stale markers from other writers are not trusted.
    const marker =
      name &&
      peerFingerprint &&
      (!current.seed || current.seed.peerFingerprint === peerFingerprint)
        ? { name, peerFingerprint }
        : null;
    await Browser.storage.sync.set({
      [key]: next.bindings,
      ...(current.hasMarker || marker ? { [originKey]: marker } : {}),
    });
  });
}

import type { IconAssociations } from 'material-icon-theme';
import { getManagedBindings, mergeManagedBindings } from './page-config';
import {
  type BindingConfig,
  readBindingMaps,
  updateBindingMap,
} from './user-config';

// Material normalizes keys to lowercase, with the last spelling winning.
const index = (bindings: IconAssociations) =>
  new Map(
    Object.entries(bindings).map(([name, value]) => [
      name.toLowerCase(),
      { name, value },
    ])
  );

export function effectiveBindingEntries(bindings: IconAssociations) {
  return [...index(bindings).values()];
}

function getBindingValue(bindings: IconAssociations, name: string) {
  return index(bindings).get(name.toLowerCase())?.value ?? null;
}

// Material expands each configured folder into these five names. Detect
// overlapping rules without guessing which order a browser stores them in.
function folderAliases(name: string) {
  return [name, `.${name}`, `_${name}`, `-${name}`, `__${name}__`];
}

function hasAliasOverlap(
  config: BindingConfig,
  bindings: IconAssociations,
  name: string
) {
  if (config !== 'folderIconBindings') return false;
  const key = name.toLowerCase();
  const names = new Set(folderAliases(key));
  return Object.keys(bindings).some((candidate) => {
    const other = candidate.toLowerCase();
    return (
      other !== key && folderAliases(other).some((alias) => names.has(alias))
    );
  });
}

const aliasBlocked =
  'Folder rules overlap. Reopen the picker or review the rules in icon settings and browser policy.';
const managedPrecedence =
  'A managed icon rule would still win. The icon was not changed.';

async function readBindingPolicy(config: BindingConfig) {
  return (await getManagedBindings())[config];
}

const effectiveMap = (
  policy: IconAssociations | undefined,
  user: IconAssociations
) => mergeManagedBindings(policy, user) ?? user;

// Both the options dialog (autosave) and explorer (explicit Save) edit one
// shared map. Apply only their changed keys to the latest stored map.
export async function saveBindingChanges(
  config: BindingConfig,
  domain: string,
  before: IconAssociations,
  after: IconAssociations,
  inherit: boolean
) {
  const old = index(before),
    next = index(after);
  const edits = new Set(
    [...old.keys(), ...next.keys()].filter((key) => {
      const a = old.get(key),
        b = next.get(key);
      return a?.value !== b?.value || a?.name !== b?.name;
    })
  );
  if (!edits.size) return;
  await updateBindingMap(config, domain, async ({ own, defaults }) => {
    const stored = own ?? (inherit ? defaults : {});
    const policy = inherit ? await readBindingPolicy(config) : undefined;
    if (
      inherit &&
      [...edits].some((name) =>
        hasAliasOverlap(config, effectiveMap(policy, stored), name)
      )
    )
      throw new Error(aliasBlocked);
    const latest = index(stored);
    let changed = false;
    for (const key of edits) {
      const row = latest.get(key);
      const value = row?.value;
      if (value !== next.get(key)?.value || row?.name !== next.get(key)?.name)
        changed = true;
      if (value !== old.get(key)?.value && value !== next.get(key)?.value)
        throw new Error(bindingChanged);
    }
    if (!changed) return;
    const result = Object.entries(stored).filter(
      ([name]) => !edits.has(name.toLowerCase())
    );
    for (const key of edits) {
      const row = next.get(key);
      if (row) result.push([row.name, row.value]);
    }
    const bindings = Object.fromEntries(result);
    if (policy) {
      const proposed = effectiveMap(policy, bindings);
      for (const name of edits) {
        const requested = next.get(name)?.value;
        if (
          requested &&
          requested.toLowerCase() !==
            getBindingValue(proposed, name)?.toLowerCase()
        )
          throw new Error(managedPrecedence);
      }
    }
    const [key] = edits;
    return {
      bindings,
      seedFor: !own && inherit && edits.size === 1 ? key : undefined,
    };
  });
}

const bindingChanged =
  'This binding changed in another window. Reopen the editor to see the latest settings.';

type ResetBinding = {
  source: 'inherit' | 'copy' | 'automatic';
  value: string | null;
};

function planReset(
  own: IconAssociations | null,
  defaults: IconAssociations,
  name: string,
  seedName: string | undefined
): { preview: ResetBinding; next: IconAssociations | null } | null {
  const key = name.toLowerCase();
  const existing = own && index(own).get(key);
  if (!own || !existing) return null;
  const fallback = index(defaults).get(key);
  // The picker created this domain map for just this name. A global edit in
  // the meantime does not turn its copied peer entries into local choices.
  if (seedName === key)
    return {
      preview: { source: 'inherit', value: fallback?.value ?? null },
      next: null,
    };
  if (fallback?.value === existing.value) return null;

  const entries = Object.entries(own).flatMap(([candidate, value]) => {
    if (candidate.toLowerCase() !== key) return [[candidate, value]];
    return fallback && candidate === existing.name
      ? [[fallback.name, fallback.value]]
      : [];
  });
  return {
    preview: fallback
      ? { source: 'copy', value: fallback.value }
      : { source: 'automatic', value: null },
    next: Object.fromEntries(entries),
  };
}

function inspectExplorerSetting(
  config: BindingConfig,
  name: string,
  { own, defaults, seed }: Awaited<ReturnType<typeof readBindingMaps>>,
  policy: IconAssociations | undefined
) {
  const stored = own ?? defaults;
  const effective = effectiveMap(policy, stored);
  const plan = planReset(own, defaults, name, seed?.name);
  const afterReset = plan && effectiveMap(policy, plan.next ?? defaults);
  const resetValue =
    afterReset && plan
      ? policy
        ? getBindingValue(afterReset, name)
        : plan.preview.value
      : null;
  const policyBlocksCopy =
    policy &&
    plan?.preview.source === 'copy' &&
    resetValue?.toLowerCase() !== plan.preview.value?.toLowerCase();
  const aliasConflict = hasAliasOverlap(config, effective, name)
    ? 'edit'
    : (afterReset && hasAliasOverlap(config, afterReset, name)) ||
        policyBlocksCopy
      ? 'reset'
      : undefined;
  const value = aliasConflict === 'edit' ? null : getBindingValue(stored, name);
  const currentValue =
    aliasConflict === 'edit' ? null : getBindingValue(effective, name);
  return {
    value,
    currentValue,
    plan,
    reset:
      !aliasConflict && plan ? { ...plan.preview, value: resetValue } : null,
    aliasConflict,
  };
}

export async function readExplorerSetting(
  config: BindingConfig,
  domain: string,
  name: string
) {
  const [values, policy] = await Promise.all([
    readBindingMaps(config, domain),
    readBindingPolicy(config),
  ]);
  const { value, currentValue, reset, aliasConflict } = inspectExplorerSetting(
    config,
    name,
    values,
    policy
  );
  return {
    value,
    reset,
    ...(value !== currentValue ? { currentValue } : {}),
    ...(aliasConflict ? { aliasConflict } : {}),
  };
}

export function resetExplorerSetting(
  config: BindingConfig,
  domain: string,
  name: string,
  expectedValue: string | null,
  expectedReset: ResetBinding
) {
  return updateBindingMap(config, domain, async (values) => {
    const { plan, value, reset, aliasConflict } = inspectExplorerSetting(
      config,
      name,
      values,
      await readBindingPolicy(config)
    );
    if (aliasConflict)
      throw new Error(
        config === 'folderIconBindings' ? aliasBlocked : managedPrecedence
      );
    if (
      !plan ||
      !reset ||
      value !== expectedValue ||
      reset.source !== expectedReset.source ||
      reset.value !== expectedReset.value
    )
      throw new Error(bindingChanged);
    return plan.next === null ? null : { bindings: plan.next };
  });
}

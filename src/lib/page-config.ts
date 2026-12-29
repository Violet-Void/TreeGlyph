import { IconAssociations, IconPackValue } from 'material-icon-theme';
import Browser from 'webextension-polyfill';
import { hardDefaults } from './user-config';

export type ResolvedPageConfig = {
  iconPack: IconPackValue;
  fileBindings?: IconAssociations;
  folderBindings?: IconAssociations;
  enabled: boolean;
};

type ManagedBindings = {
  fileIconBindings?: IconAssociations;
  folderIconBindings?: IconAssociations;
};

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function readStringBindings(value: unknown): IconAssociations | undefined {
  const bindings = asRecord(value);
  if (!bindings) return undefined;
  return Object.fromEntries(
    Object.entries(bindings).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  );
}

/** Read browser policy bindings, which do not share a schema across browsers. */
export async function getManagedBindings(): Promise<ManagedBindings> {
  try {
    const result = asRecord(
      await Browser.storage.managed.get([
        'fileIconBindings',
        'folderIconBindings',
      ])
    );
    return {
      fileIconBindings: readStringBindings(result?.fileIconBindings),
      folderIconBindings: readStringBindings(result?.folderIconBindings),
    };
  } catch {
    // Managed storage may be unavailable or reject when no policy is set.
    return {};
  }
}

export function mergeManagedBindings(
  managed: IconAssociations | undefined,
  user: IconAssociations | undefined
) {
  return managed ? { ...managed, ...user } : user;
}

export async function getResolvedPageConfig(
  domain = window.location.hostname
): Promise<ResolvedPageConfig> {
  const [result, managed] = await Promise.all([
    Browser.storage.sync.get({
      [`${domain}:iconPack`]: null,
      'default:iconPack': hardDefaults.iconPack,
      [`${domain}:fileIconBindings`]: null,
      'default:fileIconBindings': hardDefaults.fileIconBindings,
      [`${domain}:folderIconBindings`]: null,
      'default:folderIconBindings': hardDefaults.folderIconBindings,
      [`${domain}:extEnabled`]: null,
      'default:extEnabled': hardDefaults.extEnabled,
    }),
    getManagedBindings(),
  ]);

  const fileBindings = (result[`${domain}:fileIconBindings`] ??
    result['default:fileIconBindings']) as IconAssociations | undefined;
  const folderBindings = (result[`${domain}:folderIconBindings`] ??
    result['default:folderIconBindings']) as IconAssociations | undefined;

  return {
    iconPack: (result[`${domain}:iconPack`] ??
      result['default:iconPack']) as IconPackValue,
    fileBindings: mergeManagedBindings(managed.fileIconBindings, fileBindings),
    folderBindings: mergeManagedBindings(
      managed.folderIconBindings,
      folderBindings
    ),
    enabled: Boolean(
      result[`${domain}:extEnabled`] ?? result['default:extEnabled']
    ),
  };
}

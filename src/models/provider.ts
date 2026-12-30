import { ProviderCustomMapping } from './providerCustomMapping';

export type Provider = {
  name: string;
  domains: { host: string; test: RegExp }[];
  selectors: {
    filename: string;
    icon: string;
    row: string;
    detect: string | null;
  };
  // Providers opt in only where row metadata verifies a repository-relative path for the exact file shown.
  filePaths?: {
    context: () => string | null;
    fromRow: (row: HTMLElement, context: string | null) => string | undefined;
    watchTheme?: (refresh: () => void) => void;
  };
  canSelfHost: boolean;
  isCustom: boolean;
  onAdd: (row: HTMLElement, callback: () => void) => void;
  getIsDirectory: (params: { row: HTMLElement; icon: HTMLElement }) => boolean;
  getIsSubmodule: (params: { row: HTMLElement; icon: HTMLElement }) => boolean;
  getIsSymlink: (params: { row: HTMLElement; icon: HTMLElement }) => boolean;
  // Only an explicit filename or wildcard association may override this
  // provider's symlink icon. Built-in filename/extension matches may not.
  symlinkFileBindingKeys?: ReadonlySet<string>;
  getIsExpanded?: (params: { row: HTMLElement; icon: HTMLElement }) => boolean;
  getIsLightTheme: () => boolean;
  replaceIcon: (oldIcon: HTMLElement, newIcon: HTMLElement) => void;
  transformFileName: (
    rowEl: HTMLElement,
    iconEl: HTMLElement,
    fileName: string
  ) => string;
  /**
   * Array of custom mappings for special folder/file handling, e.g. workflows, actions, etc.
   */
  customMappings?: ProviderCustomMapping[];
};

export type Domain = Pick<Provider, 'name' | 'isCustom'> & {
  isDefault: boolean;
};

export type ProviderMap = Record<string, string>;

import { Manifest } from 'material-icon-theme';
import Browser from 'webextension-polyfill';
import iconsList from '../icon-list.json';
import { Provider } from '../models';
import { isExtensionlessScriptPath } from './script-paths';

const iconsListTyped = iconsList as Record<string, string>;

// Track the last request separately from the rendered icon: a Safari
// background request can fail or arrive after the row moves again.
const pathIconRequests = new WeakMap<
  HTMLElement,
  { scriptPath: boolean; iconName: string; scriptTheme?: boolean }
>();

export function replaceIconInRow(
  itemRow: HTMLElement,
  provider: Provider,
  manifest: Manifest,
  pathContext: string | null = provider.filePaths?.context() ?? null
): void {
  // TreeGlyph supplies the exact basename on its opt-in row: search results
  // and compressed folders may render a different visible label.
  let fileName =
    itemRow.getAttribute('data-treeglyph-material-filename') ??
    itemRow
      .querySelector(provider.selectors.filename)
      ?.textContent // get the last folder for the icon
      ?.split('/')
      .reverse()[0]
      // when using textContent, it can add multiple types of whitespace,
      // using regex to replace them with a single space,
      // can be used later to transform the filename
      .replace(/\s+/g, ' ')
      .trim();
  if (!fileName) return;

  const iconEl = itemRow.querySelector(
    provider.selectors.icon
  ) as HTMLElement | null;
  if (!iconEl) return;
  const painted = iconEl.getAttribute('data-treeglyph-icons');
  if (painted && !provider.filePaths) return;

  fileName = provider.transformFileName(itemRow, iconEl, fileName);

  const scriptPath =
    !fileName.includes('.') &&
    isExtensionlessScriptPath(
      provider.filePaths?.fromRow(itemRow, pathContext)
    );
  const lastRequest = pathIconRequests.get(iconEl);
  if (
    painted &&
    lastRequest?.scriptPath === scriptPath &&
    lastRequest.iconName ===
      iconEl.getAttribute('data-treeglyph-icons-iconname') &&
    iconEl.getAttribute('data-treeglyph-icons-filename') === fileName &&
    (lastRequest.scriptTheme === undefined ||
      lastRequest.scriptTheme === provider.getIsLightTheme())
  ) {
    return;
  }
  replaceIcon(iconEl, fileName, itemRow, provider, manifest, scriptPath);
}

export function refreshScriptPathTheme(
  provider: Provider,
  manifest: Manifest,
  pathContext: string | null
): void {
  for (const row of document.querySelectorAll<HTMLElement>(
    provider.selectors.row
  )) {
    const icon = row.querySelector<HTMLElement>(provider.selectors.icon);
    // Include pending Safari fallback requests, not just already-painted SVGs.
    if (icon && pathIconRequests.get(icon)?.scriptTheme !== undefined) {
      replaceIconInRow(row, provider, manifest, pathContext);
    }
  }
}

function replaceIcon(
  iconEl: HTMLElement,
  fileName: string,
  itemRow: HTMLElement,
  provider: Provider,
  manifest: Manifest,
  scriptPath: boolean
): void {
  const isDir = provider.getIsDirectory({ row: itemRow, icon: iconEl });
  const isSubmodule = provider.getIsSubmodule({ row: itemRow, icon: iconEl });
  const isSymlink = provider.getIsSymlink({ row: itemRow, icon: iconEl });

  // Check for customMappings and use the first matching mapping's iconName
  let customIconName: string | undefined;
  if (provider.customMappings) {
    for (const mapping of provider.customMappings) {
      if (mapping.match({ row: itemRow, icon: iconEl })) {
        customIconName = mapping.iconName;
        break;
      }
    }
  }

  const lowerFileName = fileName.toLowerCase();
  const fileExtensions: string[] = [];
  if (fileName.length <= 255) {
    for (let i = 0; i < fileName.length; i += 1) {
      if (fileName[i] === '.') fileExtensions.push(lowerFileName.slice(i + 1));
    }
  }

  const isLightTheme = provider.getIsLightTheme();
  const scriptIcon = isLightTheme ? 'script-terminal-light' : 'script-terminal';

  let iconName = customIconName;
  if (!iconName) {
    iconName = lookForMatch(
      fileName,
      lowerFileName,
      fileExtensions,
      isDir,
      isSubmodule,
      isSymlink,
      manifest
    );
  }

  const usesScriptFallback = !iconName && scriptPath;
  iconName ??= usesScriptFallback ? scriptIcon : 'file';

  if (isLightTheme) {
    iconName = lookForLightMatch(
      iconName,
      fileName,
      fileExtensions,
      isDir,
      manifest
    );
  }

  // If the folder is expanded, use the expanded variant of the icon
  const isExpanded =
    isDir && provider.getIsExpanded?.({ row: itemRow, icon: iconEl });
  if (isExpanded) {
    const lowerFN = fileName.toLowerCase();
    const expandedName =
      manifest.folderNamesExpanded?.[fileName] ??
      manifest.folderNamesExpanded?.[lowerFN] ??
      `${iconName}-open`;
    iconName = expandedName;
  }

  // An explicit binding may use the very same asset but must not be retinted.
  const scriptTheme =
    usesScriptFallback && iconName === scriptIcon ? isLightTheme : undefined;

  // get correct icon name from icon list
  iconName =
    iconsListTyped[iconName] ??
    (isDir ? (isExpanded ? 'folder-open.svg' : 'folder.svg') : 'file.svg');

  if (provider.filePaths) {
    pathIconRequests.set(iconEl, { scriptPath, iconName, scriptTheme });
  }
  replaceElementWithIcon(iconEl, iconName, fileName, provider);
}

export function replayRenderedIcon(
  iconEl: HTMLElement,
  iconName: string,
  fileName: string,
  provider: Provider
): void {
  // A settings replay reads the visible asset, which may lag a Safari row request.
  const planned = pathIconRequests.get(iconEl);
  const pending = pendingIcons.get(iconEl);
  if (
    pending?.provider === provider &&
    pending.iconName === planned?.iconName &&
    pending.iconName !== iconName
  ) {
    return;
  }
  replaceElementWithIcon(iconEl, iconName, fileName, provider);
}

export function replaceElementWithIcon(
  iconEl: HTMLElement,
  iconName: string,
  fileName: string,
  provider: Provider
): void {
  const newSVG = document.createElement('img');
  newSVG.setAttribute('data-treeglyph-icons', 'icon');
  newSVG.setAttribute('data-treeglyph-icons-iconname', iconName ?? '');
  newSVG.setAttribute('data-treeglyph-icons-filename', fileName);

  if (!isSafari) {
    newSVG.src = Browser.runtime.getURL(iconName);
    provider.replaceIcon(iconEl, newSVG);
    return;
  }

  const pending = pendingIcons.get(iconEl);
  if (
    pending?.iconName === iconName &&
    pending.fileName === fileName &&
    pending.provider === provider
  ) {
    return;
  }

  // Do not write a pending attribute to the observed host DOM: providers
  // such as Azure treat that mutation as a new row update before the lookup
  // can finish. Object identity also distinguishes A -> B -> A requests.
  const request = { iconName, fileName, provider };
  pendingIcons.set(iconEl, request);
  getIconDataUrl(iconName).then((url) => {
    if (pendingIcons.get(iconEl) !== request) return;
    pendingIcons.delete(iconEl);
    if (!url) return;
    newSVG.src = url;
    provider.replaceIcon(iconEl, newSVG);
  });
}

// Safari applies the page's CSP (img-src) to extension URLs, so icons are
// inlined as data: URLs read by the background script.
const isSafari = Browser.runtime.getURL('').startsWith('safari-web-extension:');
const dataUrls = new Map<string, Promise<string | undefined>>();
const pendingIcons = new WeakMap<
  HTMLElement,
  { iconName: string; fileName: string; provider: Provider }
>();

function getIconDataUrl(iconName: string): Promise<string | undefined> {
  let url = dataUrls.get(iconName);
  if (!url) {
    url = Browser.runtime.sendMessage({ cmd: 'getIconDataUrl', iconName }).then(
      (res) => res as string | undefined,
      () => {
        dataUrls.delete(iconName); // retry on the next row; the original icon stays meanwhile
        return undefined;
      }
    );
    dataUrls.set(iconName, url);
  }
  return url;
}

function lookForMatch(
  fileName: string,
  lowerFileName: string,
  fileExtensions: string[],
  isDir: boolean,
  isSubmodule: boolean,
  isSymlink: boolean,
  manifest: Manifest
): string | undefined {
  if (isSubmodule) return 'folder-git';
  if (isSymlink) return 'folder-symlink';

  if (!isDir) {
    if (manifest.fileNames?.[fileName]) return manifest.fileNames?.[fileName];
    if (manifest.fileNames?.[lowerFileName])
      return manifest.fileNames?.[lowerFileName];

    for (const ext of fileExtensions) {
      if (manifest.fileExtensions?.[ext]) return manifest.fileExtensions?.[ext];
      if (manifest.languageIds?.[ext]) return manifest.languageIds?.[ext];
    }

    return undefined;
  }

  if (manifest.folderNames?.[fileName]) return manifest.folderNames?.[fileName];
  if (manifest.folderNames?.[lowerFileName])
    return manifest.folderNames?.[lowerFileName];

  return 'folder';
}

function lookForLightMatch(
  iconName: string,
  fileName: string,
  fileExtensions: string[],
  isDir: boolean,
  manifest: Manifest
): string {
  // A light variant may change the palette, not the winning association.
  // The generated light map can retain e.g. toml_light after an exact file
  // name has been rebound to Python. Prefer the selected asset's own variant.
  const lightVariant = (mapped?: string) => {
    const variant = `${iconName}_light`;
    if (mapped && (!mapped.endsWith('_light') || mapped === variant)) return mapped;
    return iconsListTyped[variant] ? variant : iconName;
  };
  const key = fileName.toLowerCase();
  if (isDir) return lightVariant(manifest.light?.folderNames?.[fileName] ?? manifest.light?.folderNames?.[key]);
  const exact = manifest.fileNames?.[fileName] ?? manifest.fileNames?.[key];
  if (exact) return lightVariant(manifest.light?.fileNames?.[fileName] ?? manifest.light?.fileNames?.[key]);
  for (const ext of fileExtensions) {
    if (manifest.fileExtensions?.[ext] === iconName || manifest.languageIds?.[ext] === iconName)
      return lightVariant(manifest.light?.fileExtensions?.[ext]);
  }
  return lightVariant();
}

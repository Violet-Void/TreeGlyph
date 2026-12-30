import { Manifest } from 'material-icon-theme';
import Browser from 'webextension-polyfill';
import iconsList from '../icon-list.json';
import { Provider } from '../models';
import { isExtensionlessScriptPath } from './script-paths';

const iconsListTyped = iconsList as Record<string, string>;
type IconMap = Record<string, string> | undefined;

// Real file names such as 'constructor' can also name inherited JS properties.
// Only the manifest or asset index's own string values identify icons.
function ownIcon(map: IconMap, key: string): string | undefined {
  const value = map && Object.hasOwn(map, key) ? map[key] : undefined;
  return typeof value === 'string' && value ? value : undefined;
}

function namedIcon(
  map: IconMap,
  name: string,
  lower: string
): string | undefined {
  return (
    ownIcon(map, name) ?? (name !== lower ? ownIcon(map, lower) : undefined)
  );
}

// Track the last request separately from the rendered icon: a Safari
// background request can fail or arrive after the row moves again.
const pathIconRequests = new WeakMap<
  HTMLElement,
  { scriptPath: boolean; iconName: string; assetTheme?: boolean }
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
    (lastRequest.assetTheme === undefined ||
      lastRequest.assetTheme === provider.getIsLightTheme())
  ) {
    return;
  }
  replaceIcon(iconEl, fileName, itemRow, provider, manifest, scriptPath);
}

export function refreshPathTheme(
  provider: Provider,
  manifest: Manifest,
  pathContext: string | null
): void {
  for (const row of document.querySelectorAll<HTMLElement>(
    provider.selectors.row
  )) {
    const icon = row.querySelector<HTMLElement>(provider.selectors.icon);
    // Include pending Safari fallback requests, not just already-painted SVGs.
    if (icon && pathIconRequests.get(icon)?.assetTheme !== undefined) {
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
  const matched =
    customIconName ??
    lookForMatch(
      fileName,
      lowerFileName,
      fileExtensions,
      isDir,
      isSubmodule,
      isSymlink,
      manifest,
      provider.symlinkFileBindingKeys
    );
  const isExpanded =
    isDir && provider.getIsExpanded?.({ row: itemRow, icon: iconEl });
  const resolveAsset = (light: boolean) => {
    let name =
      matched ??
      (scriptPath
        ? light
          ? 'script-terminal-light'
          : 'script-terminal'
        : 'file');
    if (isExpanded) {
      name =
        namedIcon(manifest.folderNamesExpanded, fileName, lowerFileName) ??
        `${name}-open`;
    }
    if (light) {
      name = lookForLightMatch(
        name,
        fileName,
        fileExtensions,
        isDir,
        manifest,
        isExpanded
      );
    }
    return (
      ownIcon(iconsListTyped, name) ??
      (isDir ? (isExpanded ? 'folder-open.svg' : 'folder.svg') : 'file.svg')
    );
  };
  const iconName = resolveAsset(isLightTheme);
  if (provider.filePaths) {
    // Watch only surfaces that change theme in place, and only repaint rows
    // whose winning association actually selects a different asset.
    const assetTheme =
      provider.filePaths.watchTheme && resolveAsset(!isLightTheme) !== iconName
        ? isLightTheme
        : undefined;
    pathIconRequests.set(iconEl, { scriptPath, iconName, assetTheme });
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
  manifest: Manifest,
  symlinkBindings?: ReadonlySet<string>
): string | undefined {
  if (isSubmodule) return 'folder-git';
  if (isSymlink && (isDir || !symlinkBindings?.size)) return 'folder-symlink';

  if (isDir)
    return namedIcon(manifest.folderNames, fileName, lowerFileName) ?? 'folder';
  if (!isSymlink || symlinkBindings?.has(lowerFileName)) {
    // Explicit keys are generated in lowercase; a mixed-case stock spelling
    // (e.g. Caddyfile) can remain beside the selected association.
    const exact = isSymlink
      ? ownIcon(manifest.fileNames, lowerFileName)
      : namedIcon(manifest.fileNames, fileName, lowerFileName);
    if (exact) return exact;
  }
  for (const ext of fileExtensions) {
    if (isSymlink && !symlinkBindings?.has(`*.${ext}`)) continue;
    const association =
      ownIcon(manifest.fileExtensions, ext) ??
      (!isSymlink ? ownIcon(manifest.languageIds, ext) : undefined);
    if (association) return association;
  }
  return isSymlink ? 'folder-symlink' : undefined;
}

function lookForLightMatch(
  iconName: string,
  fileName: string,
  fileExtensions: string[],
  isDir: boolean,
  manifest: Manifest,
  expanded = false
): string {
  // A light variant may change the palette, not the winning association.
  // The generated light map can retain e.g. toml_light after an exact file
  // name has been rebound to Python. Prefer the selected asset's own variant.
  const lightVariant = (mapped?: string) => {
    const variant = `${iconName}_light`;
    if (mapped && (!mapped.endsWith('_light') || mapped === variant))
      return mapped;
    return ownIcon(iconsListTyped, variant) ? variant : iconName;
  };
  const key = fileName.toLowerCase();
  if (isDir) {
    const names = expanded
      ? manifest.light?.folderNamesExpanded
      : manifest.light?.folderNames;
    return lightVariant(namedIcon(names, fileName, key));
  }
  if (namedIcon(manifest.fileNames, fileName, key)) {
    return lightVariant(namedIcon(manifest.light?.fileNames, fileName, key));
  }
  for (const ext of fileExtensions) {
    if (
      ownIcon(manifest.fileExtensions, ext) === iconName ||
      ownIcon(manifest.languageIds, ext) === iconName
    )
      return lightVariant(ownIcon(manifest.light?.fileExtensions, ext));
  }
  return lightVariant();
}

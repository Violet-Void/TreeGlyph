import Browser from 'webextension-polyfill';
import iconFiles from './icon-list.json';
import {
  explorerBindingHash,
  explorerDomain,
  isExplorerBinding,
} from './lib/explorer-binding';
import { startSidebarMenu } from './lib/sidebar-sites';
import { restoreRegisteredCustomProviderScripts } from './providers';

startSidebarMenu();
const bundledIcons = new Set<string>(Object.values(iconFiles));

Browser.runtime.onInstalled.addListener(() => {
  restoreRegisteredCustomProviderScripts();
});

Browser.runtime.onStartup.addListener(() => {
  restoreRegisteredCustomProviderScripts();
});

// Safari: content scripts can't load extension URLs on pages with a strict CSP,
// so they ask for icons as data: URLs instead (see replace-icon.ts).
Browser.runtime.onMessage.addListener((message: unknown) => {
  if (!message || typeof message !== 'object') return undefined;
  const { cmd, iconName } = message as { cmd?: string; iconName?: string };
  if (
    cmd !== 'getIconDataUrl' ||
    typeof iconName !== 'string' ||
    !bundledIcons.has(iconName)
  )
    return undefined;
  return fetch(Browser.runtime.getURL(iconName))
    .then((res) => res.text())
    .then(
      (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    );
});

Browser.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'sync' && changes.customProviders) {
    restoreRegisteredCustomProviderScripts();
  }
});

Browser.runtime.onMessage.addListener(
  (message: unknown, sender: Browser.Runtime.MessageSender) => {
    if (
      message &&
      typeof message === 'object' &&
      'cmd' in message &&
      message.cmd === 'openTreeGlyphOptions' &&
      sender.id === Browser.runtime.id &&
      sender.frameId === 0
    )
      return Browser.runtime.openOptionsPage();
    if (
      !message ||
      typeof message !== 'object' ||
      !('cmd' in message) ||
      message.cmd !== 'openExplorerIconPicker' ||
      !('target' in message) ||
      !isExplorerBinding(message.target) ||
      sender.frameId !== 0 ||
      !sender.tab ||
      !sender.url ||
      new URL(sender.url).origin !== `https://${explorerDomain}`
    )
      return undefined;
    const url =
      Browser.runtime.getURL('options.html') +
      explorerBindingHash(message.target);
    return Browser.tabs.create({ url }).then(() => true);
  }
);

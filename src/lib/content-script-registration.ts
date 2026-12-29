import Browser from 'webextension-polyfill';
import { getExtensionOriginPattern } from './url-patterns';

export const CONTENT_SCRIPT_ID = 'treeglyph-icons';

export const getContentScriptPattern = getExtensionOriginPattern;

export async function registerContentScriptForHost(
  host: string
): Promise<void> {
  const pattern = getContentScriptPattern(host);
  // One id per canonical origin pattern. The background and popup may restore
  // different hosts at the same time; neither should rewrite the other's matches.
  const id = `${CONTENT_SCRIPT_ID}-host-${encodeURIComponent(pattern)}`;
  const scripts = await Browser.scripting.getRegisteredContentScripts({
    ids: [CONTENT_SCRIPT_ID, id],
  });
  // An older install may already cover this host with the shared script.
  // Leave that registration untouched and do not install a second copy.
  if (scripts.some((script) => script.matches?.includes(pattern))) return;

  if (scripts.some((script) => script.id === id)) {
    await Browser.scripting.updateContentScripts([{ id, matches: [pattern] }]);
    return;
  }

  try {
    await Browser.scripting.registerContentScripts([
      {
        id,
        js: ['./main.js'],
        css: ['./injected-startup.css', './injected-styles.css'],
        matches: [pattern],
        runAt: 'document_start',
      },
    ]);
  } catch (error) {
    // Another context can win the same-host race. Only accept that outcome
    // when the browser confirms this exact registration; propagate real failures.
    const installed = await Browser.scripting.getRegisteredContentScripts({
      ids: [id],
    });
    if (
      !installed.some(
        (script) => script.id === id && script.matches?.includes(pattern)
      )
    ) {
      throw error;
    }
  }
}

export async function executeContentScriptInTab(tabId: number): Promise<void> {
  await Browser.scripting.insertCSS({
    files: ['./injected-startup.css', './injected-styles.css'],
    target: { tabId },
  });

  await Browser.scripting.executeScript({
    files: ['./main.js'],
    target: { tabId },
  });
}

export async function ensureContentScriptInjectedInTab(
  tabId: number
): Promise<void> {
  try {
    await Browser.tabs.sendMessage(tabId, { cmd: 'contentScriptReady' });
  } catch {
    await executeContentScriptInTab(tabId);
  }
}

export async function ensureContentScriptRegisteredForTab(
  tab: Browser.Tabs.Tab
): Promise<void> {
  if (!tab.id || !tab.url) return;

  await registerContentScriptForHost(tab.url);
  await ensureContentScriptInjectedInTab(tab.id);
}

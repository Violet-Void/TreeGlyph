import Browser from 'webextension-polyfill';

// A host grant for icons must not silently enable a navigation sidebar. Its own
// persistent registration is also the enable flag. Revoking the grant removes it.
const addId = 'treeglyph-sidebar-enable';
const removeId = 'treeglyph-sidebar-disable';
const prefix = 'treeglyph-sidebar:';
const sidebarFiles = [
  'main.js',
  'sidebar/firefox-shim.js',
  'sidebar/browser-polyfill.js',
  'sidebar/content.js',
];

export function sidebarSite(raw: string | undefined) {
  if (!raw) return;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return;
  }
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    (url.protocol === 'https:' && url.hostname === 'github.com')
  )
    return;
  const match = url.protocol + '//' + url.hostname + '/*';
  return { match, id: prefix + encodeURIComponent(match) };
}

export function startSidebarMenu() {
  const menus = Browser.contextMenus;
  if (!menus || !Browser.scripting?.registerContentScripts) return;
  Browser.runtime.onInstalled.addListener(() => {
    for (const [id, title] of [
      [addId, 'Enable TreeGlyph sidebar on this site (after reload)'],
      [removeId, 'Disable TreeGlyph sidebar on this site (after reload)'],
    ]) {
      menus.create({
        id,
        title,
        contexts: ['action'],
        documentUrlPatterns: ['http://*/*', 'https://*/*'],
      });
    }
  });
  menus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== addId && info.menuItemId !== removeId) return;
    if (!tab?.id || !tab.url) return;
    // GitHub is declared statically in the manifest, not registered via the
    // scripting API. Its menu controls the sidebar mount on the next load.
    let url: URL;
    try {
      url = new URL(tab.url);
    } catch {
      return;
    }
    if (url.protocol === 'https:' && url.hostname === 'github.com') {
      await Browser.storage.local.set({
        treeglyphGithubSidebar: info.menuItemId === addId,
      });
      return;
    }
    const site = sidebarSite(tab?.url);
    if (!site) return;
    if (info.menuItemId === addId) {
      // Request inside the gesture. Do not request all origins or remove a
      // permission shared with a separately configured icon provider.
      if (!(await Browser.permissions.request({ origins: [site.match] })))
        return;
      const previous = await Browser.scripting.getRegisteredContentScripts({
        ids: [site.id],
      });
      if (!previous.length)
        await Browser.scripting.registerContentScripts([
          {
            id: site.id,
            matches: [site.match],
            js: sidebarFiles,
            css: ['injected-sidebar.css'],
            runAt: 'document_idle',
          },
        ]);
      // Activation on next navigation prevents a tab that changed hosts while
      // the permission prompt was open from receiving another site's script.
    } else {
      const previous = await Browser.scripting.getRegisteredContentScripts({
        ids: [site.id],
      });
      if (previous.length)
        await Browser.scripting.unregisterContentScripts({ ids: [site.id] });
    }
  });
  Browser.permissions.onRemoved.addListener(async ({ origins }) => {
    if (!origins?.length) return;
    for (const script of await Browser.scripting.getRegisteredContentScripts()) {
      if (
        script.id.startsWith(prefix) &&
        script.matches?.length &&
        !(await Browser.permissions.contains({ origins: script.matches }))
      )
        await Browser.scripting.unregisterContentScripts({ ids: [script.id] });
    }
  });
}

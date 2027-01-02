# TreeGlyph

TreeGlyph puts a navigable repository sidebar and a configurable file-icon theme in **one browser extension**. Install one build, not a sidebar plus a companion.

TreeGlyph starts dark without changing the site's theme. Choose **Theme** in the sidebar gear’s **Appearance** section, or **TreeGlyph appearance**
in extension settings, to select **Dark**, **Void** (deep violet-black with lavender accents), **Light**, **Snow** (cool white and slate blue),
**Paper** (warm ivory and umber), or **Follow system** instead.
The choice applies to TreeGlyph's sidebar, popup, icon picker and settings.

## Load the local build

In Chromium or Edge, open the extensions page, enable developer mode, click **Load unpacked**, and select **`dist/chrome-edge`**. Reload a repository page. The TreeGlyph handle opens a floating panel on the right by default. A saved left-side preference still wins. While TreeGlyph’s own tree is open and available, the GitHub code-view tree gets out of the way; closing TreeGlyph restores GitHub’s original state. By default, Auto leaves GitHub’s pull-request files tree in place. With the optional [GitHub file column](#experimental-github-file-column), Auto opens TreeGlyph inside a supported Files changed pane instead. You can still prefer GitHub’s tree in Settings. Its gear groups settings into **Appearance**, **File tree**, **Sidebar**, and **Advanced**. Advanced holds pull-request controls, shortcuts, and host-specific access tokens; the GitHub tools group appears only on GitHub. Under **File tree**, **Customize icon bindings** opens the extension’s icon options. The toolbar popup always offers global appearance and icon defaults, even on an unsupported or extension page. On a supported site, the popup also lets you override icon visibility, size and pack for that site. For per-site file/folder bindings, choose the toolbar gear (**Open options**), then **Configure icon bindings** on the site’s card. Options previews the selected pack and size using real file and folder icons. For a GitHub name override, use the sidebar gear → **Customize icon bindings** → **GitHub icon picker**. The host file listing stays free of TreeGlyph action buttons. A compressed row such as `src/components` keeps its full visible label but resolves its icon from `components`.

Use Firefox’s **about:debugging → This Firefox → Load Temporary Add-on**, choosing `dist/firefox/manifest.json`. Safari packaging requires macOS and Xcode; `dist/safari` contains the extension resources. These are platform variants of the same extension, not separate products to install together. Disable other sidebar/icon extensions during testing to avoid two renderers drawing the same page.

## Build and test

Use the Node 24 version in `.node-version` (mise or your preferred Node manager), npm 12, and `zip` for archives. Everything runs from this folder, with public locked npm packages only. No registry token, other checkout, global package install, or user config changes are required. The tracked .npmrc contains public project settings only; never put tokens there.

```sh
npm run setup         # npm ci for both isolated dependency trees
npm run dev           # initial build, then rebuild on local source edits (Ctrl-C to stop)
npm run build         # one-off production build for all browsers
npm run lint          # root source + sidebar
npm run typecheck
npm test              # both unit suites, one Vitest runner
npm run check:bundles
npm run test:e2e -- --workers=1 # offline Chromium with disposable profiles
npm run bundle        # fresh validated build + out/TreeGlyph-<target>-<version>.zip
npm run package       # archive an already-built dist/ (does not rebuild)
```

For a local install or ZIP handoff, run `npm run bundle` after source changes. The ZIPs in `out/` target Chrome/Edge, Firefox, and Safari. For Chrome or Edge, open your browser’s extensions page, enable Developer mode, and use **Load unpacked** with `dist/chrome-edge/` (or extract the Chrome/Edge ZIP into a stable folder first). Reload the extension after rebuilding. In Firefox, select the Firefox ZIP via `about:debugging` → **This Firefox** → **Load Temporary Add-on**; temporary add-ons are removed when Firefox restarts. A persistent install can require browser/store signing. Safari needs the macOS wrapper described below.

For a one-shot development smoke build use `npm run dev -- --once`. Sidebar and icon settings keep separate React major versions and npm locks; root scripts manage both. The sidebar pins compatible React 18 typings and four patched dependency versions. Its package version tracks internal storage-schema migrations; only the root version identifies the installable extension. Optional live tests require `TREEGLYPH_LIVE_E2E=1` and an explicitly chosen `TREEGLYPH_LIVE_FIXTURE_REPO=owner/repo` with the expected fixture files/branches/PRs. Commit-page drift probes also read `TREEGLYPH_LIVE_FIXTURE_COMMIT` (the full 40-character SHA of a commit in that repository) and `TREEGLYPH_LIVE_FIXTURE_COMMIT_SUBJECT` (its actual subject, e.g. from `git show -s --format=%s <sha>`). Any subject works; these checks verify display, not a title format. The default tests never need that repository.
The E2E smoke test uses a new temporary profile and synthetic GitHub/API responses. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an available Chromium binary or use Playwright’s Chromium. The Chromium build is also the Edge target. On a Mac, run `npm run package-safari` after building to create a local Xcode wrapper. No release, upload, remote account, or installed browser profile is required for the local build.

## Customize the file tree

Open the tree’s **Settings** gear and look under **File tree**. **Icon size**
updates file and folder glyphs immediately; **Compact layout** independently
changes row density. With **File icons → Material**, choose a **Material pack**
to preview its standard glyphs, then reload the page to use it. Icon size and
Material pack are site overrides. If Options lists that site, its row reflects
both icon settings; a sidebar-only custom host need not have an Options row.
Choose **Use default** for size or pack to follow its global value again.
Folder compression and expansion history are in the same section; PR comments
and diff counts are under **Advanced**.

Pinning an open tree keeps it open on the current page; future navigation still
follows your auto-expand or saved expansion preference. On ordinary pages,
the pinned panel overlays rather than shrinking the host below tablet width.
Widen the window or narrow the panel to restore its reserved space.

## Experimental GitHub file column

In the file tree's gear, enable **Use GitHub’s file column (experimental)**.
When GitHub actually reserves a left Files column, the open TreeGlyph tree
fits inside it. In a pull request’s **Files changed** view with a supported
split, TreeGlyph shows changed files there: the diff keeps its original width.
Use **GitHub files** to restore GitHub’s file filter and navigation;
review actions and the diff stay available. An explicit preference for
GitHub’s native tree is honored on auto-expand.

On ordinary repository pages without that column, TreeGlyph returns to your
saved side and pin mode. On review pages without a usable split (including
Conversation, hidden/native overlays and unrecognized layouts), a handle on
your saved side opens a temporary drawer; it never reserves another column
next to status, assignees or diffs. The preference does not overwrite your
saved placement or GitHub’s pane state. On access failure, native files stay
available; use the in-column switch or your sidebar shortcut to open access
settings. Outside the native column, an ordinary Float handle still opens on
hover; use its gear for settings. The existing
right-floating layout remains the default with this experiment off.

## Features and permissions

- The sidebar starts enabled on HTTPS GitHub. Its toolbar action context menu can disable it there or enable it again without changing native icons. On a supported enterprise, Gitea or Gitee site the same menu requests a site grant. Reload after changing it. The icon engine also supports GitLab, Bitbucket, Azure and other existing providers. Map a custom icon provider from the popup. A site grant for icons alone does **not** enable the sidebar. Neither control removes the other component’s grant.
- Local sidebar preferences (including any manually entered access token) stay in extension-local storage; icon bindings and layout preferences use sync storage, plus managed bindings on Chromium/Edge. This extension has a new identity and does not read settings from either previous extension.
- Without credentials public navigation works within the provider’s limits. A personal access token is optional for private repos/rate limits. Use only a token issued by the host shown in the sidebar; never paste credentials from another host. On GitHub, if the API rejects a saved token or its response cannot be loaded, use **Manage access token** in the sidebar to replace it or explicitly clear it. **Retry loading tree** still uses the saved token; it does not silently switch to anonymous requests. This local build does not use any upstream OAuth app or telemetry account. To enable the optional GitHub OAuth path, build with both `TREEGLYPH_GITHUB_OAUTH_CLIENT_ID` and `TREEGLYPH_OAUTH_EXCHANGE_ORIGIN` set to your own public client ID and bare HTTPS exchange origin serving `POST /oauth/github?code=...`. Keep the client secret on your service, **never** in the build. Only an explicitly initiated flow with matching state and path is exchanged. The exchange is not deployed or exercised by local tests.
- Chromium managed settings retain the existing `fileIconBindings` / `folderIconBindings` object keys. Set policy for **TreeGlyph’s actual extension ID**, not one of the source extensions. User bindings take precedence.
- One root package owns the public manifest, worker, popup, options and browser builds. `sidebar/` is an internal React/webpack component with its own locked dependencies so its React version does not affect the options UI. It has no installable manifest and no separate background. No sibling checkouts are needed to build.
- The sidebar ships VSCode and native themes as alternatives to its default Material theme. See [source snapshots](licenses/SOURCES.md) and [third-party notices](licenses/THIRD-PARTY-NOTICES.md) for provenance and icon licenses.

## See changes in the browser

From this repository run `npm run dev:browser`. It builds TreeGlyph, starts the normal file watcher, opens a **separate Chromium window** with just the unpacked extension, and shows its local settings page. Navigate to a repository in that window to see the file tree and icons, or choose the initial page explicitly:

```sh
npm run dev:browser -- --url https://github.com/OWNER/REPO
```

After an edit the terminal reports a rebuild. In the **preview window**, open `chrome://extensions`, enable Developer mode if needed, click **Reload** on TreeGlyph, then refresh the repository tab. Builds are automatic; the extension reload is deliberately manual.

Close the preview browser or press Ctrl-C in its terminal to stop the watcher and discard its temporary profile. It does not use or change your normal browser profile, sign-in or extensions. The launcher uses an already-installed Playwright Chromium or system Chromium; set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an absolute executable path if needed. No browser is installed automatically. `--offline` opens local settings and blocks HTTP(S); `--headless` is available for smoke tests. Run `npm run test:dev-browser` for the real local, headless launcher and cleanup check.

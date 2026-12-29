# TreeGlyph

TreeGlyph puts a navigable repository sidebar and a configurable file-icon theme in **one browser extension**. Install one build, not a sidebar plus a companion.

## Load the local build

In Chromium or Edge, open the extensions page, enable developer mode, click **Load unpacked**, and select **`dist/chrome-edge`**. Reload a repository page. The TreeGlyph handle opens the sidebar. Its gear controls navigation, search, folder compression and the sidebar theme; **Open TreeGlyph icon settings** opens the same extension’s icon options. The toolbar popup controls the current site’s icons, sizes, pack and file/folder bindings. The paint button on supported GitHub explorer entries edits name bindings. A compressed row such as `src/components` keeps its full visible label but resolves its icon from `components`.

Use Firefox’s **about:debugging → This Firefox → Load Temporary Add-on**, choosing `dist/firefox/manifest.json`. Safari packaging requires macOS and Xcode; `dist/safari` contains the extension resources. These are platform variants of the same extension, not separate products to install together. Disable other sidebar/icon extensions during testing to avoid two renderers drawing the same page.

## Build and test

Requires Node.js 24.15+ (tested with Node 24), npm, Yarn Classic 1.22 for the sidebar’s pinned legacy toolchain, and `zip` only for archives. Starting from a clean checkout:

```sh
npm run setup         # installs both locked dependency sets inside this repo
npm run build         # emits one manifest and one background per browser
npm test              # icon engine and integration unit tests
npm run test:sidebar  # navigation/renderer unit tests
npm run check-type-safety
npm run check:sidebar
npm run check:bundles      # check all packaged entry points, IDs and notices
npm run test:e2e -- --workers=1 # offline Chromium tests; no signed-in profile
npm run package       # out/TreeGlyph-<target>-<version>.zip
```

Live GitHub specs are opt-in only (`TREEGLYPH_LIVE_E2E=1`). The E2E smoke test uses a new temporary profile and synthetic GitHub/API responses. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an available Chromium binary or use Playwright’s Chromium. The Chromium build is also the Edge target. On a Mac, run `npm run package-safari` after building to create a local Xcode wrapper. No release, upload, remote account, or installed browser profile is required for the local build.

## Features and permissions

- The sidebar starts enabled on HTTPS GitHub. Its toolbar action context menu can disable it there or enable it again without changing native icons. On a supported enterprise, Gitea or Gitee site the same menu requests a site grant. Reload after changing it. The icon engine also supports GitLab, Bitbucket, Azure and other existing providers. Map a custom icon provider from the popup. A site grant for icons alone does **not** enable the sidebar. Neither control removes the other component’s grant.
- Local sidebar preferences (including any manually entered access token) stay in extension-local storage; icon bindings and layout preferences use sync storage, plus managed bindings on Chromium/Edge. This extension has a new identity and does not read settings from either previous extension.
- Without credentials public navigation works within the provider’s limits. A personal access token is optional for private repos/rate limits. This local build does not use any upstream OAuth app or telemetry account. To enable the optional GitHub OAuth path, build with both `TREEGLYPH_GITHUB_OAUTH_CLIENT_ID` and `TREEGLYPH_OAUTH_EXCHANGE_ORIGIN` set to your own public client ID and bare HTTPS exchange origin serving `POST /oauth/github?code=...`. Keep the client secret on your service, **never** in the build. Only an explicitly initiated flow with matching state and path is exchanged. The exchange is not deployed or exercised by local tests.
- Chromium managed settings retain the existing `fileIconBindings` / `folderIconBindings` object keys. Set policy for **TreeGlyph’s actual extension ID**, not one of the source extensions. User bindings take precedence.
- One root package owns the public manifest, worker, popup, options and browser builds. `sidebar/` is an internal React/webpack component with its own locked dependencies so its React version does not affect the options UI. It has no installable manifest and no separate background. No sibling checkouts are needed to build.
- The sidebar ships VSCode and native themes as alternatives to its default Material theme. See [source snapshots](licenses/SOURCES.md) and [third-party notices](licenses/THIRD-PARTY-NOTICES.md) for provenance and icon licenses.

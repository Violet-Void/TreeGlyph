# Sidebar browser tests

TreeGlyph's default tests use disposable profiles and synthetic traffic at the repository root. The optional sidebar suite exercises real GitHub UI; it requires `TREEGLYPH_LIVE_E2E=1` and an explicitly supplied disposable profile for signed-in tests. The commit-page probes use the fixture repository’s own `TREEGLYPH_LIVE_FIXTURE_COMMIT` and `TREEGLYPH_LIVE_FIXTURE_COMMIT_SUBJECT`. It does not provision OAuth tokens or change GitHub Feature Previews automatically. Historical paired-extension and account maintenance tooling is not part of TreeGlyph.

## Writing specs: user flows first, script only when essential

This suite audits what a real signed-in user experiences. Write each spec as the
**human operation** — real `click()` / `hover()` / `press()` on the controls a
user actually sees, real keyboard input, and real navigation the way a user
navigates (clicking nav tabs, file nodes, the branch picker, "back"). Index
quality: a maintainer should be able to read the steps and recognize what a
person did, and anyone watching the video should see those steps.

Use a **script-based step only when it is genuinely essential** for that test,
and justify it in a comment next to it:

- **Counting structure** (drift tripwires) — `page.evaluate` over selectors is
  essential; a user can't "click" a selector count.
- **Setup that must not pollute the shared profile** — the URL-config channel
  (`?treeglyph-config-…`) and token provisioning (via the OAuth/`chrome.storage`
  flow in a disposable fixture) are setup, not behavior under test; keep them
  clearly scoped to setup.
- **An implementation-level invariant that only exists as such** — e.g. the
  Turbo `body`-swap root-identity test, or a synthetic click where a real
  mouse deterministically tears the page down. Say why it's the only way.

Two rules of thumb that prevent both false failures and false confidence:

1. **Don't wait on GitHub internals to drive the test.** Avoid
   `waitForFunction(() => window.Turbo !== undefined)` and `Turbo.visit(...)`.
   GitHub only ships soft navigation (Turbo/PJAX) when the account has the
   modern Feature-Preview cohort enabled; at the all-OFF floor it serves a
   legacy render with full page loads. Specs should drive the real user action
   and assert the outcome. If a spec's premise is a soft-nav invariant, detect
   soft-nav at runtime and skip/branch honestly rather than waiting on a
   global that may legitimately be absent.
2. **Detect GitHub's own file tree by visibility, not existence.** When a spec
   depends on whether GitHub shows its native file tree, require the element
   to be present **and** have a non-zero bounding box
   (`getBoundingClientRect()` width×height > 0) — not merely that
   `#repos-file-tree` or its expand toggle exists. See
   `feature.auto-collapse-hint.signed-in.spec.ts` for the canonical check. If
   the native tree is really shown and the spec exercises **TreeGlyph's** tree,
   open TreeGlyph first (real tentacle click) before continuing; if the spec's
   goal is the defer/collapse behavior itself, assert that collapse.

The floor-dependence (rule 1) is exactly why the two-pass matrix multiplies
specs; a spec that silently can't run under one floor should say so explicitly
(an honest skip) rather than pass vacuously or fail on a missing global.

## Optional live suite

For an explicitly authorized live run, choose a disposable repository with the layout above. From the TreeGlyph root (replace the path and slug with **that** fixture):

```sh
(
  fixture=/path/to/your/fixture-checkout
  export TREEGLYPH_LIVE_E2E=1
  export TREEGLYPH_LIVE_FIXTURE_REPO=YOUR-ORG/YOUR-FIXTURE
  export TREEGLYPH_LIVE_FIXTURE_COMMIT="$(git -C "$fixture" rev-parse HEAD)"
  export TREEGLYPH_LIVE_FIXTURE_COMMIT_SUBJECT="$(git -C "$fixture" show -s --format=%s "$TREEGLYPH_LIVE_FIXTURE_COMMIT")"
  cd sidebar && node node_modules/@playwright/test/cli.js test --workers=1
)
```

Add `--list` after `--workers=1` for discovery without opening GitHub. No fixture checkout is needed for normal development or offline tests.
Supply `PLAYWRIGHT_PROFILE` only for an isolated test profile intended for that live run.
No profile or credential is checked in. The former upstream account/CI bootstrapping,
second-extension loading, and scheduled Feature Preview changes are not part of this suite.
The offline one-install acceptance test is the default in TreeGlyph.

## Spec families

- `drift.*` — tripwires for GitHub changing out from under us. They assert
  structure (selector presence, page shape, CSS vars, the Feature Preview
  tracker membership), not TreeGlyph behavior. When GitHub ships a change these
  go red first, pointing at what to re-verify. Floor-dependent structure is
  asserted against the floor it belongs to (the CSS vars baseline has an
  `off` variant).
- `pjax.*` — soft-navigation (pjax/turbo) transitions keep TreeGlyph mounted and
  correct.
- `feature.*` — a specific TreeGlyph feature end to end.
- `nav.*`, `state.*`, `ui.*`, `lifecycle.*`, `theme.*`, `error.*`,
  `keyboard.*` — the remaining surfaces, grouped by area.
- `maint.*` — maintenance helpers (e.g. capture a CSS baseline), not asserts.
- `*.signed-in.*` — requires a disposable test profile; skips without it.
- `baseline` and `signed-in` are the two intentional family-less anchors:
  the anonymous and signed-in "sidebar mounts at all" smoke checks. Every
  other spec carries a `<family>.` prefix.

`selectors.ts` centralizes selectors with a comment per entry explaining why
it is stable. Prefer adding there over inlining a selector in a spec.

## Feature → coverage map

Keep this current when adding specs or TreeGlyph features. "Covered" means a
spec actively asserts the behavior — not merely that the page renders.

| TreeGlyph feature / surface        | Spec                                   | Status |
| ------------------------------- | -------------------------------------- | ------ |
| Sidebar mounts on repo          | `baseline`, `signed-in`                | ✅ |
| Absent on github.com home       | `nav.homepage-absent`                  | ✅ |
| Empty repo handling             | `feature.empty-project`                | ✅ |
| Branch name resolution / switch | `feature.branch-switch`, `nav.branch-content` | ✅ |
| Repository file links | Root `repository-tree-links.spec` (offline) | On a slash-named branch, normal and raw links open the escaped filename. Pasting after Copy permalink yields the immutable SHA URL for that file. |
| Auto-expand to current file     | `feature.expand-to-target`             | ✅ |
| File search                     | `ui.search`                            | ✅ |
| Copy-snippet button             | `feature.copy-snippet`                 | ✅ |
| Keyboard shortcuts              | `keyboard.shortcut`                    | ✅ |
| File tree keyboard navigation   | `keyboard.tree-navigation`             | ✅ signed-in only. **Matrix: mode × source × method** (2 × 4 × 2 = 16 cells) **+ a PR diff-tree block**. mode ∈ {persistent, float}; source ∈ {repo-root, blob, subfolder, issue}; method ∈ {keyboard, mouse}. Opening a file navigates to `/blob/`. **keyboard** ⇒ focus stays in `.file-explorer`, persistent stays expanded, a final ArrowDown still moves the highlight (continuity). **mouse** is the negative control ⇒ persistent + explicit defer + native tree auto-collapses and releases focus as before the fix; float just smoke-checks the open navigated (no collapse ⇒ nothing dispatches focus away). Non-vacuous: the persistent-keyboard cells FAIL without the fix; float-keyboard + all mouse cells pass either way (coverage/guards). Skips a cell if the bar can't expand or no leaf file is found (drift). **`issue` source** is the cross-context case: an issue page renders the default-branch repo tree, and opening a file changes the committed repo meta, which flashes `RepoContextWrapper`'s `disabled` state and remounts the sidebar — the fix keeps `keyboardNavRef` alive (module singleton) across the remount and re-seeds expand/focus on mount, so the same assertions hold; without it the bar remounts collapsed with focus on `<body>`. **PR diff-tree block** (`pull/<N>/changes`, persistent): the changed-files tree's leaves are diff anchors and opening one is a same-page `#diff-<hash>` scroll (no navigation, no collapse). Asserts focus stays in the tree (the focusout-guard restores it from `<body>`) and arrowing stays live — the highlight may reset (the `#diff` hash re-fires the after-redirect path, which recomputes an empty current-path on a changes page and clears it) so ArrowDown re-anchors rather than necessarily moving off the opened file. Native-tree (GitHub Feature Preview) state is runtime-detected, not toggled; the nightly run flips it externally and re-runs. At the all-OFF floor the open is a full document load, so each keyboard cell drives the open and asserts the destination but skips the focus-continuity half (a module singleton cannot cross a new JS context) |
| Dock mode (float/persistent) | `state.toggle-mode-persistence`; root `pinned-layout.spec` (offline) | Pin/unpin keeps an open tree visible across same-page fragments without changing its navigation policy. Neither the shortcut nor the handle remembers an open panel when a fatal error prevents it from opening. Narrow screens, a widened panel or classic scrollbars can switch the pin to a full-host-width overlay; space returns on either side after content changes, including a scrollbar appearing on an already-pinned fixed-size host, a replaced body, a reduced-motion form toggle, a nested CSS transition and a late-loading image. Opposite host margins count toward the actual fit. |
| Sidebar placement (left/right)  | `state.placement-right`                | ✅ right dock via URL-config (`sidebarPlacement="right"` + `intelligentToggle=true` to pin expanded past the signed-in native repo tree); asserts `.placement-right` body wrapper, absence of `.placement-left`, and the right-side body indent `html[data-with-treeglyph-spacing="right"]`. Right is the default; an explicit left preference is covered in the root Chromium suite |
| Sidebar auto-collapse hint (persistent + auto, native tree shown) | `feature.auto-collapse-hint.signed-in` | ✅ signed-in only. A blob page is the reliable trigger: github.com renders the code-view file tree (`#repos-file-tree`) by default there, so persistent + auto stays collapsed and `turbo:load` (fires on initial load too) raises the hint. Asserts the bar is collapsed, the hint popover is visible, Dismiss hides it, a reload re-fires it (not one-time-ever), and "Don't show again" gates it off. Skips if the native tree isn't shown (drift / narrow viewport). PR pages also have a native tree but only past a file-count threshold and behind an "Expand file tree" toggle, so they're not used as the fixture |
| Defer to GitHub native file tree (`deferToNativeFileTree`) | `feature.native-tree-defer.signed-in`; root `treeglyph.spec` (offline) | On a signed-in blob page with GitHub’s tree visible, the first spec checks explicit native deferral versus automatic expansion. The root offline PR fixture checks default deferral, manual opening, and saved overrides. Hint display and dismissal are tested separately by `feature.auto-collapse-hint.signed-in` on a code page. |
| No auto-expand on issue pages   | `feature.issue-page.signed-in`         | ✅ signed-in only. `shouldExpandSideBar()` excludes issue pages (isInIssuePage was removed), so persistent + auto stays collapsed on `/issues/<N>` — unlike code/commit/pull pages. Asserts the bar is collapsed, no auto-collapse hint appears (issues have no native tree — this is NOT the native-tree collapse), and the default-branch tree still loads when the user expands manually. Control test: pinned expanded (`intelligentToggle=true`) on the same issue page expands and renders the tree, proving the page is a valid TreeGlyph page that just doesn't auto-expand |
| Built-in TreeGlyph Material icons | `feature.material-icons` | Tests one installed extension, folder state, decoded icons and live switching to the bundled VSCode theme. |
| Cogwheel icon controls | Root `cogwheel-icons.spec` (offline) | Real gear edits share Options' site size/pack overrides; reset each independently to global, keyboard selection, immediate Material/VS Code/GitHub glyph size and standard pack preview changes, reloaded named/legacy theme-default pack assets, nonempty native glyph paths inside all four label edges at XL, and no extension warnings. Gear and Options component tests cover storage-event recovery after a failed read, without showing partial defaults. |
| Grouped sidebar settings | Root `treeglyph.spec` and `grouped-settings` (offline) | One gear; labeled Appearance / File tree / Sidebar / Advanced groups; keyboard switch/disclosure operation and shortcut persistence; no extension warnings or page errors when opening unpinned settings with disabled controls; masked host-scoped token entry; permanently visible modifier and preferred-tree help; focus restoration; compact selectors, placement radios and Void control contrast. |
| Sidebar appearance and disclosure | theme.mount (live), root treeglyph.spec (offline) | Palette mounts on the real surface. Fresh light-host/dark-sidebar contrast, saved Light/System, keyboard-selectable Snow/Paper with exact panel, options, popup and picker colors, light Material glyphs, active row-action tints, late failed saves in both controls, media changes, cross-window settings, folder chevron orientation and keyboard expansion use the isolated compiled extension. |
| pjax/turbo navigation           | `pjax.*`                               | ✅ |
| Invalid token and connection recovery | [Root offline recovery spec](../../e2e/access-token-recovery.spec.ts) | Synthetic expired token (401), malformed saved token rejected before a request is sent, transport failure before or after headers, interrupted and malformed bodies at HTTP 200 and 403, permission (403), rate limit, and private/missing (404); real save/clear/replace/retry UI, labeled standalone recovery section with responsive token input controls; delayed repository metadata and tree responses after token replacement cannot override the new tree, its deferred folder SHAs or start a stale submodule fetch; a complete empty folder toggles without loading, and a deferred folder 401 has working retry and token settings; no account or external API. |
| Rate-limit error UI             | `error.api-rate-limit`                 | ✅ |
| PR page mount + file tree       | `nav.pull-request-page`                | ✅ |
| PR metadata badge | [Root native-column spec](../../e2e/native-column.spec.ts) (offline) | Modern Conversation and classic Files changed show only the PR title, linked to the conversation. The drawer truncates long titles visually but retains the full accessible name and hover text. An unknown header falls back to the PR number; repository and issue pages keep their branch link. |
| Same-title PR navigation | [Root PR identity spec](../../e2e/pull-request-identity.spec.ts) (offline) | A same-document visit to a different PR with the same title replaces the previous changed files and opens the new PR's matching diff. |
| Delayed PR page swap | [Root PR settling spec](../../e2e/pull-request-settling.spec.ts) (offline) | When the URL updates before the page, the settled Files view recovers its diff link and viewed flag, and Conversation recovers all changed files using the new file count. Repeated settled events and fragment-only visits do not reload the tree. |
| Same-PR routes and pagination | [Root PR route spec](../../e2e/pull-request-routes.spec.ts) (offline) | Conversation to Files and poll-only query changes/Back retain the right diff links and viewed state. A large outgoing PR cannot supply a different target’s title or schedule extra pages. |
| Poll-only PR titles | [Root title navigation spec](../../e2e/pull-request-title-navigation.spec.ts) (offline) | Without a Turbo/PJAX event, classic and modern headings whose separate number matches the target PR supply the real badge title on forward visits and Back. |
| PR repository and history provenance | [Root PR provenance spec](../../e2e/pull-request-provenance.spec.ts) (offline) | A new repository head tag cannot authenticate an outgoing same-number PR title. A fast settled visit followed immediately by Back still restores the original file tree. |
| PR file node click → in-page jump to that file's diff (already on files/changes page) | `nav.pull-request-page` | ✅ same-page hash jump; asserts the page hash becomes `#diff-<hash>` and the matching diff block scrolls into view. Works in **both** experiences (classic `/files` and the New Files Changed `/changes` route), so the full scroll contract holds across the matrix. Relies only on the hash + `#diff-<id>` block (no `[data-path]`) |
| PR file node click from the conversation page → cross-page nav to the diff | `nav.pull-request-page` | ✅ runtime-branches on the active experience (detected from the node's resolved href: `/files` = classic, `/changes` = new). **Classic:** fragment preserved, scrolls to the diff (full contract). **New experience:** GitHub's React `/changes` router lands on the page but DROPS the `#diff-` fragment, so it does NOT scroll — pins the reduced contract (reached `/changes` + the file's diff block is present in the DOM). The scroll gap is a documented GitHub-SPA limitation, not a TreeGlyph bug (a direct full-load of the same `/changes#diff-…` URL scrolls fine) |
| PR file node click in single-file mode → selects that file | `feature.pr-single-file-mode.signed-in` | ✅ New Files Changed Experience only: large PRs offer `?mode=single` (one diff at a time in `#diff-comparison-viewer-container`). TreeGlyph carries the `?mode=single` query through the node href, so a click is a same-page hash swap; asserts the target file's diff becomes the visible, in-viewport block. Navigates straight to `?mode=single` and skips when the viewer didn't mount (classic experience / all-OFF pass) |
| PR body indent in persistent dock mode (native PR tree absent) | `feature.pr-body-indent.signed-in` | ✅ with left placement set explicitly, asserts `<html data-with-treeglyph-spacing="left">` (→ body margin) after clicking a node on `/changes`, when GitHub's native PR file tree is not active; skips the native-tree-shown case (TreeGlyph defers the gutter to it) |
| PR files-page DOM reuse — no redundant page refetch | `feature.pr-files-dom-reuse.signed-in` | ✅ New Files Changed Experience only: on `/changes`, building the tree must reuse the loaded page document, not refetch `github.com/<owner>/<repo>/pull/<N>/files`. Spies on `page.on('request')` and asserts that fetch never fires. Guards `isInPullFilesPage()` (URLHelper.ts), which once matched only `/files` and so dropped the reuse fast path on `/changes` — a perf-only regression invisible to every output assertion (the refetched `/files` doc returns the same new-experience data), which is why the matrix alone never caught it |
| PR per-file viewed markers (initial render) | `feature.pr-diff-summaries.signed-in` | ✅ (both experiences via matrix) |
| PR viewed markers — live update + reload persistence | `feature.pr-diff-summaries.signed-in` | ✅ classic `change` path: drives the checkbox, asserts the marker flips live, reloads and asserts the persisted state, then restores; skips on the new experience |
| PR per-file diff stats (`.node-item-diff`)   | `feature.pr-diff-summaries.signed-in` | ✅ asserts the badge + change-count title |
| PR per-file comment counts (`node.comments`) | `feature.pr-diff-summaries.signed-in` | ✅ asserts the `.node-item-comment` badge + "N active" title on PR #197's `.babelrc` (a live in-diff comment). Guards the `getCommentsMap` bucketing fix: it now splits on `line === null` (outdated → resolved) instead of `position === null`, which mislabelled every current comment as resolved and rendered no badge. Verified against real PRs — GitHub's line-based review API keeps a non-null `position` on outdated comments but nulls their `line` |
| OAuth token entry point         | `feature.oauth`; `AccessTokenSettings.test.tsx` | Token-less fixture covers link/manual fallback. Component tests verify a pending exchange reveals the token disclosure on mount or later, stays open after completion, and respects manual toggling. |
| Code folding in blob view       | `feature.code-fold`                    | ✅ disabled on github.com (native gutter folding covers it; legacy DOM gone), preserved for GHE; spec asserts it stays inert |
| **PR file virtualization DOM**  | —                                      | ❌ gap (`pull_request_files_virtualization`, affectsTreeGlyph: yes) |

When you close a gap, move its row up and cite the spec. When you find a new
one, add a ❌ row immediately — a written gap is a future test; a silent gap
is a future incident.

### Built-in TreeGlyph icon coverage

Run the root command `npm run test:e2e -- e2e/treeglyph.spec.ts --workers=1` for the one-install offline Chromium proof. It checks a real native file row, a compressed sidebar folder with a custom association, folder expansion, GitHub symlink icons with unbound controls, case-normalized filename overrides and single-/double-star extension bindings, VSCode fallback and the shared settings page. The same fixture exercises keyboard-only access to the existing More actions menu, arrow navigation without moving the tree selection, no extra horizontal scroll range from hidden row controls, isolation from sidebar shortcuts and Space/Page scrolling behind the open menu, Escape dismissal and return to the anchor. It also checks native icon painting after a file named `constructor` and host theme changes independent of the sidebar. No companion or account is required.

The root offline Chromium suite also exercises one settings cog, the inset panel on either side, and a 700 ms floating-panel dismissal grace period. Pointer re-entry, the search shortcut and Tab entry cancel a pending dismissal. Clicking Search before pointer exit keeps typing and keyboard result navigation working beyond the delay. The shortcut editor and its keyboard-focused Save button also remain usable after the pointer leaves settings. Returning focus to the host resumes dismissal when the pointer is still outside; an explicit close still works while editing. The same fixture checks ordinary pointer exit with and without motion, immediate keyboard/native handoff once collapse starts, and replacement/restoration across a new GitHub code-view shell without hiding nested review controls.

The root `e2e/settings-surfaces.spec.ts` uses a disposable extension profile to verify that global popup settings work on unsupported pages, synchronize to Options, and render real inherited/per-site icon pack and size previews. It also opens the actual toolbar and checks that scrolling a short popup reaches the footer.

The root `e2e/treeglyph.spec.ts` also verifies the continuous pinned light/Snow/Paper file viewport canvas and the selectable Void dark palette, including rounded panel geometry, sidebar icon theme, and host palette isolation. Void’s sidebar search, icon picker controls and outlined settings inputs have a rendered border contrast of at least 3:1 without brightening the decorative panel border.

The root offline `e2e/native-column.spec.ts` checks the optional GitHub file
column against the native source geometry before opening TreeGlyph, including
host resizing, scrolling, settings, collapse, shell replacement, mobile drawer
fallback, PR controls, native Tab order, in-place host reconciliation and
separate hit targets for GitHub’s collapse button and TreeGlyph’s return switch,
off-center pointer/keyboard auth recovery without an extra gutter, PR changed-file docking,
filter restoration, preferred-side fallback, configured toggle/search shortcuts to denied-column access settings from both saved expansion states, ordinary Float hover without focus theft and gear access on denial, retaining the saved closed preference when access settings open inside an explicit pin, and keyboard entry/return in full-width PR review drawers, including reopening retained settings after a pointer exit or a persistent drawer’s keyboard shortcut. The offline
`e2e/github-repo-diagnostics.spec.ts` separately covers a successful URL-only
repository identity and the warning for genuinely missing identity.

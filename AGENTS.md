# TreeGlyph development

One browser extension, one root manifest assembly, one local install. The icon
engine plus background/popup/options are in src/; the navigation renderer is
in sidebar/. Keep their pinned dependencies isolated, and never publish or load
the sidebar as another extension. Preserve original notices in licenses/.
Run npm run check (lint, both type checks and unit suites, build and bundle validation), and the offline Chromium
suite from README.md. For the sidebar also see sidebar/AGENTS.md. Do not rely
on a signed-in profile, server-side OAuth secrets, or a sibling checkout.

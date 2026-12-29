// An independently installed build must never exchange a code with the
// upstream project's service. Configure your own HTTPS exchange at build time.
export const treeglyphServiceHost = process.env.TREEGLYPH_EXCHANGE_HOST || ''

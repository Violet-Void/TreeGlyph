// Build just the repository tree module. Manifest and browser packaging live at the root.
const path = require('node:path')
const webpack = require('webpack')
const MiniCssExtractPlugin = require('mini-css-extract-plugin')
const root = __dirname
const src = path.join(root, 'src')
module.exports = function buildSidebar(output, options) {
  // Keep the installed component package's public API as the SVG source.
  // Recent Octicons releases intentionally no longer export build/svg/*.
  const fs = require('node:fs')
  const React = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')
  const { ChevronDownIcon, CopyIcon, CheckIcon, XIcon } = require('@primer/octicons-react')
  fs.mkdirSync(options.cssIcons, { recursive: true })
  for (const [name, Icon] of Object.entries({
    'chevron-down': ChevronDownIcon,
    copy: CopyIcon,
    check: CheckIcon,
    x: XIcon,
  })) {
    const markup = renderToStaticMarkup(React.createElement(Icon, { size: 16 }))
    const rootTag = markup.match(/^<svg\b[^>]*>/)?.[0]
    if (!rootTag) throw new Error('Expected an SVG for ' + name)
    // React's HTML markup can omit xmlns on inline SVG, but CSS data URLs
    // are standalone image documents, not children of an HTML document.
    const image = /\sxmlns=/.test(rootTag)
      ? markup
      : markup.replace(/^<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"')
    fs.writeFileSync(path.join(options.cssIcons, name + '-16.svg'), image)
  }
  const compiler = webpack({
    context: root,
    mode: 'production',
    devtool: false,
    target: 'web',
    entry: { content: './src/content.tsx' },
    output: { path: output, filename: '[name].js', uniqueName: 'treeglyphSidebar' },
    resolve: {
      alias: { '@treeglyph-sidebar-icons': options.cssIcons },
      extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
      modules: [src, path.join(root, 'node_modules'), 'node_modules'],
    },
    resolveLoader: { modules: [path.join(root, 'node_modules')] },
    module: {
      rules: [
        {
          test: /\.tsx?$/,
          include: [src, path.resolve(root, '../src/shared')],
          loader: 'swc-loader',
          options: {
            ...JSON.parse(require('node:fs').readFileSync(path.join(root, '.swcrc'), 'utf8')),
            swcrc: false,
          },
        },
        {
          test: /\.s[ac]ss$/,
          include: src,
          use: [MiniCssExtractPlugin.loader, 'css-loader', 'sass-loader'],
        },
        { test: /\.svg$/, resourceQuery: /inline/, type: 'asset/inline' },
        { test: /\.csv$/, type: 'asset/source' },
        { test: /\.png$/, type: 'asset/inline' },
      ],
    },
    plugins: [
      new MiniCssExtractPlugin({ filename: '[name].css' }),
      new webpack.DefinePlugin({
        'process.env.VERSION': JSON.stringify('v' + options.version),
        'process.env.GITHUB_OAUTH_CLIENT_ID': JSON.stringify(options.clientId),
        'process.env.TREEGLYPH_EXCHANGE_HOST': JSON.stringify(options.exchangeHost),
        'process.env.GITEE_OAUTH_CLIENT_ID': '""',
      }),
    ],
    performance: { hints: false },
    optimization: { minimize: true },
  })
  return new Promise((resolve, reject) =>
    compiler.run((err, stats) => {
      const error =
        err ||
        (stats?.hasErrors() &&
          new Error(stats.toString({ all: false, errors: true, errorDetails: true })))
      compiler.close(closeError => (error || closeError ? reject(error || closeError) : resolve()))
    }),
  )
}

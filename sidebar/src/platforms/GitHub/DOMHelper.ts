import { raiseError } from 'analytics'
import { Clippy, ClippyClassName } from 'components/Clippy'
import type { NativeColumnMode } from 'platforms/platform'
import React from 'react'
import * as s from 'superstruct'
import { $, make$ } from 'utils/$'
import { formatClass, parseIntFromElement } from 'utils/DOMHelper'
import { renderReact } from 'utils/general'
import { embeddedDataStruct, resolveCommitShortMessageMarkdown } from './embeddedDataStructures'
import * as URLHelper from './URLHelper'

const codeShell = 'react-app:is([app-name="code-view"],[app-name="react-code-view"])'
const nativeTree = '#repos-file-tree'
const prTree = 'file-tree[data-target="diff-layout.fileTree"]'
const nativeParts = [nativeTree, nativeTree + '-sidebar', '[aria-controls="repos-file-tree"]',
  '[data-testid="expand-file-tree-button-mobile"]', '[data-testid="expand-file-tree-button"]'].join(',')
const replacementPart = 'data-treeglyph-native-code-tree'

const selectors = {
  normal: {
    userName: '[itemprop="author"] > a[rel="author"]',
    repoName: '[itemprop="name"] > a[href]',
    reactApp: `react-app[app-name="react-code-view"] [data-target="react-app.reactRoot"]`,
    codeTab: '#code-tab',
    branchSwitcher: [
      `summary[title="Switch branches or tags"]`,
      `#branch-select-menu`,
      `#branch-picker-repos-header-ref-selector`,
      `#branch-picker-repos-header-ref-selector-wide`,
    ].join(),
    fileNavigation: `.file-navigation`,
    breadcrumbs: `[data-testid="breadcrumbs"]`,
    breadcrumbsFilename: `[data-testid="breadcrumbs-filename"]`,
  },
  globalNavigation: {
    navbar: {
      repositoryOwner: [
        'nav[role="navigation"][aria-label="GitHub Breadcrumb"] [id^="contextregion-usercrumb"][id$="-link"]',
        '.AppHeader-context-item[data-hovercard-type="user"]',
        '.AppHeader-context-item[data-hovercard-type="organization"]',
      ].join(),
      // its meant to be the element visually next to the `repositoryOwner` element
      repositoryName: [
        'nav[role="navigation"][aria-label="GitHub Breadcrumb"] [id^="contextregion-repositorycrumb"][id$="-link"]',
        'nav[role="navigation"] ul[role="list"] li:nth-child(2) .AppHeader-context-item',
      ].join(),
    },
    treeViewBranchSelector: ['#react-repos-tree-pane-ref-selector'].join(),
    branchSelector: [
      'button[id^="branch-picker-"]',
      // signed-in code-view picker (the `-wide` variant ships in some layouts,
      // the bare id ships in others; keep both)
      '#ref-picker-repos-header-ref-selector',
      '#ref-picker-repos-header-ref-selector-wide',
    ].join(),
    pathContext: '[data-testid="breadcrumbs"]',
    pathContextFileName: '[data-testid="breadcrumbs-filename"]',
    pathContextScreenReaderHeading: '[data-testid="screen-reader-heading"]',
    embeddedData: {
      app: 'script[type="application/json"][data-target="react-app.embeddedData"]',
      // Signed-in users get `app-name="code-view"`; anonymous users get the
      // legacy `react-code-view`. Match either.
      reactAppCodeView: codeShell + ' script[type="application/json"][data-target="react-app.embeddedData"]',
      reposOverview:
        '[partial-name="repos-overview"] script[type="application/json"][data-target="react-partial.embeddedData"]',
      pullRequest: 'script[type="application/json"][data-target="react-app.embeddedData"]',
    },
  },
}

const getDOMJSON = (selector: string, _$ = $) =>
  _$(selector, e => {
    try {
      return JSON.parse(e.textContent || '')
    } catch {
      return null
    }
  })

function getMetaFromPayload(payload: s.Infer<typeof embeddedDataStruct.repoPayload>) {
  const { repo, refInfo } = payload
  const { defaultBranch, name: repoName, ownerLogin: userName } = repo
  const { name: branchName } = refInfo

  return {
    defaultBranch,
    metaData: {
      userName,
      repoName,
      branchName,
    },
  }
}

// in code page, there is a JSON script tag in DOM with meta data
function resolveEmbeddedAppData() {
  const data = getDOMJSON(selectors.globalNavigation.embeddedData.app)
  if (s.is(data, embeddedDataStruct.app)) return getMetaFromPayload(data.payload)
}

function resolveEmbeddedCodeViewData() {
  const data = getDOMJSON(selectors.globalNavigation.embeddedData.reactAppCodeView)
  if (!s.is(data, embeddedDataStruct.codeViewApp)) return
  const p = data.payload
  // Check value-truthy, not just key presence: a payload like
  // `{ refInfo: null, codeViewLayoutRoute: { refInfo: { name: ... } } }`
  // would validate against the third union variant, but an `'in'` check on
  // the top-level key would return `null` and the caller would crash on
  // `.name`. Prefer the nested route fields — that's the authoritative
  // shape on signed-in pages; top-level refInfo is the legacy anonymous
  // form, kept as a last-resort fallback.
  const tree = ('codeViewTreeRoute' in p && p.codeViewTreeRoute?.refInfo) || null
  if (tree?.name) return { refInfo: tree }
  const layout = ('codeViewLayoutRoute' in p && p.codeViewLayoutRoute?.refInfo) || null
  if (layout?.name) return { refInfo: layout }
  const top = ('refInfo' in p && p.refInfo) || null
  if (top?.name) return { refInfo: top }
}

function resolveEmbeddedReposOverviewData() {
  const data = getDOMJSON(selectors.globalNavigation.embeddedData.reposOverview)
  if (s.is(data, embeddedDataStruct.reposOverview))
    return getMetaFromPayload(data.props.initialPayload)
}

export function resolveEmbeddedPullRequestData(doc: Document) {
  const data = getDOMJSON(selectors.globalNavigation.embeddedData.pullRequest, make$(doc))
  if (s.is(data, embeddedDataStruct.pullRequest)) return data
}

export function resolveMetaFromEmbeddedData(): {
  defaultBranch: string
  metaData: MetaData
} | void {
  return resolveEmbeddedAppData() || resolveEmbeddedReposOverviewData()
}

export function resolveMeta(): Partial<MetaData> {
  const dataFromJSON = resolveMetaFromEmbeddedData()
  if (dataFromJSON) return dataFromJSON.metaData

  const metaData = {
    userName:
      $(
        [selectors.normal.userName, selectors.globalNavigation.navbar.repositoryOwner].join(),
        e => e.textContent?.trim(),
        () => $(selectors.globalNavigation.navbar.repositoryOwner, e => e.textContent?.trim()),
      ) || undefined,
    repoName:
      $(
        [selectors.normal.repoName, selectors.globalNavigation.navbar.repositoryName].join(),
        e => e.textContent?.trim(),
        () => $(selectors.globalNavigation.navbar.repositoryName, e => e.textContent?.trim()),
      ) || undefined,
    branchName: getCurrentBranch(true),
  }
  return metaData
}

export function isInRepoPage() {
  const repoHeadSelector = '.repohead'
  const authorNameSelector = '.author[itemprop="author"]'
  const repoMetaSelector = [
    'meta[name="octolytics-dimension-repository_nwo"]',
    'meta[name="octolytics-dimension-repository_id"]',
  ].join()
  if (document.querySelector(repoMetaSelector)) return true

  return Boolean(
    document.querySelector(
      [
        repoHeadSelector,
        authorNameSelector,
        selectors.globalNavigation.navbar.repositoryOwner,
      ].join(),
    ),
  )
}

export function isInCodePage() {
  const branchListSelector = [
    selectors.normal.breadcrumbsFilename,
    selectors.normal.branchSwitcher,
  ].join()
  // The element may still exist in DOM for PR pages, but not visible
  return Boolean($(branchListSelector))
}

// Only a separate number next to the title identifies its PR. References
// inside formatted title text, controls or merge summaries are not evidence.
function adjacentPullNumber(label?: Node | null) {
  let next = label?.nextSibling
  while (next && !next.textContent?.trim()) next = next.nextSibling
  if (next?.nodeType !== Node.TEXT_NODE && !(next instanceof Element && next.tagName === 'SPAN' && !next.firstElementChild)) return
  return /^(?:-\s*)?#(\d+)$/.exec(next?.textContent?.trim() || '')?.[1]
}

function hasNativeRepositoryOrPullLink(repository: string, number: string) {
  const repo = `/${repository}`.toLowerCase()
  const pull = `${repo}/pull/${number}`
  const tabs = 'a#conversation_tab[href], a#files_tab[href]'
  const breadcrumbs = '.repohead [itemprop="name"] > a[href], nav[aria-label="GitHub Breadcrumb"] a[href]'
  return Array.from(document.body.querySelectorAll<HTMLAnchorElement>(`${tabs}, ${breadcrumbs}`)).some(link => {
    // Compare the explicit path. A fragment-only/relative href would resolve
    // against the destination URL even while it belongs to the outgoing body.
    const raw = link.getAttribute('href') || ''
    const path = (raw.startsWith(location.origin + '/') ? raw.slice(location.origin.length) : raw).split(/[?#]/, 1)[0].toLowerCase()
    return link.matches(tabs) ? [pull, pull + '/files', pull + '/changes'].includes(path) : path === repo
  })
}

export function getPullRequestTitle(target?: { number: string; repository: string; bodyRepository?: string; requireBody?: boolean }) {
  // On Conversation, PH_Title is the sticky summary (author, branches and
  // copy controls included). Only read the title text itself, never a header.
  const label = $([
    '[data-component="TitleArea"] h1[data-component="Heading"] > [data-component="Text"]:first-child',
    '[data-component="TitleArea"] [data-component="PH_Title"] .markdown-title',
    '.gh-header-title :is(.markdown-title, .js-issue-title)', // Classic PR header.
  ].join())
  const title = label?.textContent?.trim()
  if (target) {
    if (!label || !title) return
    const repositoryTag = $<HTMLMetaElement>('meta[name="octolytics-dimension-repository_nwo"]')?.content
    // Turbo can update the head and body separately; reject conflicting identities.
    const sources = [repositoryTag, target.bodyRepository].filter(Boolean)
    if (sources.some(source => source?.toLowerCase() !== target.repository.toLowerCase())) return
    if ((target.requireBody || !sources.length) && !hasNativeRepositoryOrPullLink(target.repository, target.number)) return
    let number = adjacentPullNumber(label)
    if (!number) {
      // Some modern layouts put the number only beside a second copy of
      // the same title in the sticky summary, not beside the inline h1.
      const summary = label.closest('[data-component="TitleArea"]')?.querySelector('[data-component="PH_Title"]')
      const copy = summary?.querySelector('a[href="#top"], .markdown-title') ??
        Array.from(summary?.childNodes ?? []).find(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
      if (copy?.textContent?.trim() === title) number = adjacentPullNumber(copy)
    }
    return number === target.number ? title : undefined
  }
  if (title) return title
  // Some older layouts use a heading with just a text node.
  const plainHeading = $('h1.gh-header-title, [data-component="TitleArea"] h1[data-component="PH_Title"]')
  return plainHeading && !plainHeading.firstElementChild ? plainHeading.textContent?.trim() : undefined
}

export function getCommitTitle() {
  // GitHub's current commit page ships the message in an embedded JSON
  // payload (under `payload.commitRoute.commit` on GitHub.com and
  // `payload.commit` on older/Enterprise layouts); the legacy `.commit-title`
  // element is gone in the new shell. Prefer the JSON (more stable than
  // React-generated class names); fall back to the legacy DOM selector for
  // any pages still serving the old layout.
  // Signed-in users on the unified repo shell get `app-name="repo"`;
  // anonymous / legacy layouts still ship `app-name="commits"`. Match
  // either so the commit subject keeps resolving on both. The payload
  // shape (`payload.commitRoute.commit.shortMessageMarkdown` on
  // GitHub.com, `payload.commit.shortMessageMarkdown` on legacy /
  // Enterprise pages) is unchanged between the two containers.
  const data = getDOMJSON(
    [
      'react-app[app-name="repo"] script[type="application/json"][data-target="react-app.embeddedData"]',
      'react-app[app-name="commits"] script[type="application/json"][data-target="react-app.embeddedData"]',
    ].join(),
  )
  const html = resolveCommitShortMessageMarkdown(data)
  if (html) {
    // Strip HTML tags from the markdown render (the subject is wrapped
    // in a single <div> per the current shape; this also handles inline
    // emphasis if GitHub ships any in the future). Use DOMParser rather
    // than `innerHTML =` so that any `<img>` in the message doesn't
    // start fetching its src from the extension's content-script context
    // — DOMParser builds an inert document.
    const text = new DOMParser()
      .parseFromString(html, 'text/html')
      .body.textContent?.trim()
      .replace(/\n/g, '')
    if (text) return text
  }
  const legacy = $('.commit-title')?.textContent
  return legacy?.trim().replace(/\n/g, '')
}

export function getCurrentBranch(passive = false) {
  const embeddedData = resolveEmbeddedCodeViewData()
  if (embeddedData) {
    return embeddedData.refInfo.name
  }

  {
    const treeViewSelectedBranchButtonSelector = [
      selectors.globalNavigation.treeViewBranchSelector,
    ].join()
    const treeViewSelectedBranchButtonElement = $(treeViewSelectedBranchButtonSelector)
    const branchName = treeViewSelectedBranchButtonElement?.textContent.trim()
    if (branchName) {
      return branchName
    }
  }

  const selectedBranchButtonSelector = [
    'main #branch-select-menu summary',
    'main .branch-select-menu summary',
    selectors.globalNavigation.branchSelector,
  ].join()
  const branchButtonElement = $(selectedBranchButtonSelector)
  if (branchButtonElement) {
    const branchNameSpanElement = branchButtonElement.querySelector(
      ['.ref-selector-button-text-container', 'span'].join(),
    )
    if (branchNameSpanElement) {
      const partialBranchNameFromInnerText = branchNameSpanElement.textContent?.trim() || ''
      if (partialBranchNameFromInnerText && !partialBranchNameFromInnerText.includes('…'))
        return partialBranchNameFromInnerText
    }
    const defaultTitle = 'Switch branches or tags'
    const title = branchButtonElement.title.trim()
    if (title && title !== defaultTitle && !title.includes(' ')) return title
  }

  const findFileButtonSelector = 'main .file-navigation a[data-hotkey="t"]'
  const urlFromFindFileButton = $(
    findFileButtonSelector,
    element => (element as HTMLAnchorElement).href,
  )
  if (urlFromFindFileButton) {
    const commitPathRegex = /^(.*?)\/(.*?)\/find\/(.*?)$/
    const result = urlFromFindFileButton.match(commitPathRegex)
    if (result) {
      const [_, userName, repoName, branchName] = result // eslint-disable-line @typescript-eslint/no-unused-vars
      if (!branchName.includes(' ')) return branchName
    }
  }

  const branchNameFromCodeTab = $(selectors.normal.codeTab, e => {
    if (e instanceof HTMLAnchorElement) {
      const chunks = e.href.split('/')
      const indexOfTree = chunks.indexOf('tree')
      if (indexOfTree === -1) return
      const branchName = chunks.slice(indexOfTree + 1).join('/')
      return branchName
    }
  })
  if (branchNameFromCodeTab) return branchNameFromCodeTab

  if (!passive) {
    raiseError(new Error('cannot get current branch'))
  }
}

/**
 * there are few types of pages on GitHub, mainly
 * 1. raw text: code
 * 2. rendered content: like Markdown
 * 3. preview: like image
 */
const PAGE_TYPES = {
  RAW_TEXT: 'raw_text',
  RENDERED: 'rendered',
  SEARCH: 'search',
  // PREVIEW: 'preview',
  OTHERS: 'others',
}

/**
 * this function tries to tell which type current page is of
 *
 * note: not determining through file extension here
 * because there might be files using wrong extension name
 *
 * TODO: distinguish type 'preview'
 */
function getCurrentPageType() {
  const searchResultSelector = '.search-sub-header'
  const blobPathSelector = '[aria-label="file content"]'
  const readmeSelector = 'main #readme'
  return (
    $(searchResultSelector, () => PAGE_TYPES.SEARCH) ||
    $(blobPathSelector, () => PAGE_TYPES.RAW_TEXT) ||
    $(readmeSelector, () => PAGE_TYPES.RENDERED) ||
    PAGE_TYPES.OTHERS
  )
}

/**
 * get text content of raw text content
 */
export function getCodeElement() {
  if (getCurrentPageType() === PAGE_TYPES.RAW_TEXT) {
    const codeContentSelector = 'main .data table'
    const codeContentElement = $(codeContentSelector)
    if (!codeContentElement) {
      raiseError(new Error('cannot find code content element'))
    }
    return codeContentElement
  }
}

export function attachCopySnippet() {
  // The copy-snippet feature is for the readme on code-view repo pages.
  // The readme is `article.markdown-body` in the current React shell
  // and `main div#readme article` in the legacy shell — both selectors
  // are intentionally loose. The loose selectors ALSO match `<article
  // class="markdown-body">` on issue/PR/wiki/release pages, where we
  // must NOT attach the mouseover handler. Gate by URL: only the repo
  // root (`/owner/repo`) and tree views (`/owner/repo/tree/...`) have
  // a readme rendered into the main content area.
  const { type } = URLHelper.parse()
  if (type !== undefined && type !== 'tree') return
  const readmeArticleSelector = ['article.markdown-body', 'main div#readme article'].join()
  return $(readmeArticleSelector, readmeElement => {
    const mouseOverCallback = async ({ target }: Event): Promise<void> => {
      if (!(target instanceof Element)) return
      // `mouseover` fires on the innermost element under the cursor. Current
      // GitHub readmes nest the code in `<pre><code>…`, so the target is the
      // `<code>` (or a syntax span), never the `<pre>`. Resolve up to the
      // enclosing pre instead of requiring target to BE the pre — otherwise
      // the button silently never attaches.
      const pre = target.closest('pre')
      if (!pre) return
      if (
        pre.previousSibling === null ||
        !(pre.previousSibling instanceof Element) ||
        !pre.previousSibling.classList.contains(ClippyClassName)
      ) {
        /**
         *  <article>
         *    <pre></pre>     <!-- case A -->
         *    <div class="highlight">
         *      <pre></pre>   <!-- case B -->
         *    </div>
         *  </article>
         */
        if (pre.parentNode) {
          removeAttachedOnes() // show no more than one button
          const clippyElement = await renderReact(
            React.createElement(Clippy, { codeSnippetElement: pre }),
          )
          if (clippyElement instanceof HTMLElement) {
            pre.parentNode.insertBefore(clippyElement, pre)
          }
        }
      }
    }
    function removeAttachedOnes() {
      const buttons = document.querySelectorAll(formatClass(ClippyClassName))
      buttons.forEach(button => {
        button.parentElement?.removeChild(button)
      })
    }
    readmeElement.addEventListener('mouseover', mouseOverCallback)
    return () => {
      readmeElement.removeEventListener('mouseover', mouseOverCallback)
      removeAttachedOnes()
    }
  })
}

export function getPath() {
  const folderPathElementSelector = '.file-navigation .position-relative' // available when in path like '/tree/...'
  const blobPathElementSelector = '#blob-path' // available when in path like '/blob/...'
  const pathElement =
    document.querySelector(blobPathElementSelector) ||
    document.querySelector(folderPathElementSelector)?.nextElementSibling
  if (pathElement?.querySelector('.js-repo-root')) {
    const path = (pathElement.textContent || '')
      .replace(/\n/g, '')
      .replace(/\/\s+Jump to.*/m, '')
      .trim()
      .split('/')
      .filter(Boolean)
      .slice(1) // the first is the repo's name
    return path
  }

  const pathContextElement = document.querySelector(
    selectors.globalNavigation.pathContext,
  )?.parentElement
  let path = pathContextElement?.textContent?.trim()
  if (path) {
    // [Breadcrumbs]:repoName/:path
    const screenReader = pathContextElement?.querySelector(
      selectors.globalNavigation.pathContextScreenReaderHeading,
    )
    if (screenReader) path = path.replace(screenReader.textContent || '', '')
    return path.split('/').slice(1)
  }

  return []
}

// Annotate only the active code shell's native pane and its own toggles. CSS
// owns visibility, so no host hidden/display state needs to be saved/restored.
// Turbo may replace or reclassify the shell without changing the page URL.
export function markNativeCodeTreeParts() {
  const marked = new Set<Element>()
  const possible = nativeParts + ',[' + replacementPart + ']'
  const qualifies = (el: Element) => el.isConnected && el.matches(nativeParts) &&
    Boolean(el.closest('react-app')?.matches(codeShell)) && !el.closest(prTree)
  function refresh(el: Element) {
    const eligible = qualifies(el)
    el.toggleAttribute(replacementPart, eligible)
    if (eligible) marked.add(el)
    else marked.delete(el)
  }
  function scan(root: Document | Element) {
    if (root instanceof Element && root.matches(possible)) refresh(root)
    root.querySelectorAll(possible).forEach(refresh)
  }
  const observer = new MutationObserver(records => {
    // At most the marked pane and its few toggles, not a document-wide rescan.
    for (const el of marked) if (!qualifies(el)) refresh(el)
    for (const record of records) {
      if (record.target instanceof Element && record.target.closest('#treeglyph-root')) continue
      if (record.type === 'childList') {
        record.addedNodes.forEach(node => { if (node instanceof Element) scan(node) })
      } else if (record.target instanceof Element) {
        const el = record.target
        if (el.matches('react-app,file-tree')) scan(el)
        else if (el.matches(possible)) refresh(el)
      }
    }
  })
  observer.observe(document, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['app-name', 'data-target', 'id', 'aria-controls', 'data-testid'],
  })
  scan(document)
  return () => {
    observer.disconnect()
    for (const el of marked) el.removeAttribute(replacementPart)
  }
}

export function isNativeFileTreeShown() {
  return Boolean($(nativeTree))
}

export function isNativePRFileTreeShown() {
  return $(prTree, ele => {
    // It would be set `display: hidden;` when collapsed
    const { width, height } = ele.getBoundingClientRect()
    return width * height > 0
  })
}

export function selectEnterpriseStatHeader() {
  return $('.stats-ui-enabled .server-stats')
}

export function getPullRequestFilesCount() {
  return $('#files_tab_counter', parseIntFromElement)
}

export function getPRDiffTotalStat() {
  const [added, removed] = [$('#diffstat .color-fg-success'), $('#diffstat .color-fg-danger')].map(
    e => (e ? parseIntFromElement(e) : null),
  )
  return {
    added,
    removed,
  }
}

// A PR Files pane and a repository code pane have different contracts. Only
// use the concrete, scoped split that GitHub has actually laid out. In
// particular, neither a PR assignee sidebar nor a mobile overlay is a dock.
function nativeColumnTarget(isPR: boolean) {
  if (isPR) {
    if (!URLHelper.isInPullFilesPage()) return null
    const tree = document.querySelector<HTMLElement>(prTree)
    const column = tree?.closest<HTMLElement>('[data-target~="diff-layout.sidebarContainer"]')
    const split = column?.parentElement
    const content = split?.querySelector<HTMLElement>(':scope > [data-target~="diff-layout.mainContainer"]')
    if (!tree || !column || !content || !split?.matches('[data-target~="diff-layout.layoutContainer"]') ||
      split.closest('diff-layout') !== tree.closest('diff-layout') || !tree.closest('diff-layout')) return null
    // GitHub's file filter and navigation are one child of the sidebar.
    // Replace only that child; toolbar, review actions and diff stay intact.
    let source = tree
    while (source.parentElement && source.parentElement !== column) source = source.parentElement
    if (source.parentElement !== column || Array.from(column.children).some(child =>
      child !== source && child.id !== 'treeglyph-root')) return null
    return { tree, source, column, content, slot: column }
  }
  const route = location.pathname.split('/')[3]
  if (route && route !== 'tree' && route !== 'blob') return null
  const tree = document.getElementById('repos-file-tree')
  const column = document.getElementById('repos-file-tree-sidebar')
  const content = document.getElementById('repos-split-pane-content')
  const shell = column?.closest('react-app')
  if (!tree || !column || !content || !column.contains(tree) || !column.parentElement?.contains(content) ||
    !shell?.matches(codeShell) || content.closest('react-app') !== shell || tree.closest('react-app') !== shell ||
    tree.closest(prTree)) return null
  return { tree, source: tree, column, content, slot: tree }
}

export function focusNativeReviewNavigation() {
  const target = nativeColumnTarget(true)
  if (!target) return
  const filter = target.source.querySelector<HTMLElement>('[data-target~="diff-layout.fileTreePathFilter"], input:not([disabled])')
  const firstFile = target.tree.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"], a[href], button:not([disabled])')
  const control = filter?.getClientRects().length ? filter : firstFile
  control?.focus({ preventScroll: true })
}

// GitHub owns both panes, their state and their splitter. Move ONLY our own
// mount into the native column so normal forward/reverse Tab order follows
// the replacement. Never move GitHub's DOM or click its controls.
export function watchNativeColumn(panel: HTMLElement, onMode: (mode: NativeColumnMode) => void) {
  const page = document.documentElement
  const root = panel.closest<HTMLElement>('#treeglyph-root')
  if (!root?.parentElement) return () => {}
  const mount = root
  const home = root.parentElement
  const nextAtHome = mount.nextSibling
  const sourceAttr = 'data-treeglyph-column-source'
  const panelAttr = 'data-treeglyph-column-panel'
  const pageAttr = 'data-treeglyph-column-docked'
  let source: HTMLElement | null = null
  let observed: (HTMLElement | null)[] = []
  let mode: NativeColumnMode = 'ordinary'
  let frame = 0

  function select(next: NativeColumnMode) {
    if (mode === next) return
    mode = next
    onMode(next)
  }
  function place(parent: HTMLElement, before: ChildNode | null) {
    if (before === mount || (mount.parentElement === parent && mount.nextSibling === before)) return
    const destination = parent as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void }
    if (mount.isConnected && parent.isConnected && destination.moveBefore) {
      destination.moveBefore(mount, before)
    } else {
      const focused = document.activeElement
      parent.insertBefore(mount, before)
      if (focused instanceof HTMLElement && mount.contains(focused) && document.activeElement !== focused)
        focused.focus({ preventScroll: true })
    }
  }
  function release(fallback: NativeColumnMode) {
    if (source) {
      source.removeAttribute(sourceAttr)
      source = null
      panel.removeAttribute(panelAttr)
      page.removeAttribute(pageAttr)
      for (const key of ['left', 'top', 'width', 'height'])
        mount.style.removeProperty('--treeglyph-column-' + key)
      const parent = home.isConnected ? home : document.body
      if (parent) place(parent, nextAtHome?.parentNode === parent ? nextAtHome : null)
    }
    select(fallback)
  }
  function update() {
    frame = 0
    const isPR = !!URLHelper.isInPullPage()
    const fallback = isPR ? 'review-drawer' : 'ordinary'
    const target = nativeColumnTarget(isPR)
    const elements = target ? [target.tree, target.source, target.column, target.content, mount, document.body] : [document.body]
    if (elements.length !== observed.length || elements.some((el, i) => observed[i] !== el)) {
      observed = elements
      resize.disconnect()
      for (const el of observed) if (el) resize.observe(el)
    }
    if (!target) return release(fallback)
    const { tree, column, content, slot } = target
    if (tree.closest('[hidden],[inert],[aria-hidden="true"]') || getComputedStyle(target.source).visibility !== 'visible' ||
      !tree.getBoundingClientRect().height) return release(fallback)
    const c = column.getBoundingClientRect()
    const code = content.getBoundingClientRect()
    const rect = slot.getBoundingClientRect()
    // Stacked or overlapping panes do not reserve a side column.
    if (!c.width || !code.width || c.right > code.left + 1 ||
      Math.min(c.bottom, code.bottom) <= Math.max(c.top, code.top)) return release(fallback)
    const left = Math.max(0, c.left, rect.left)
    const right = Math.min(page.clientWidth, c.right, rect.right)
    const top = Math.max(0, c.top, rect.top)
    const bottom = Math.min(page.clientHeight, c.bottom, rect.bottom)
    if (right <= left || bottom <= top) return release(fallback)
    if (source !== target.source) {
      source?.removeAttribute(sourceAttr)
      source = target.source
    }
    if (!source.hasAttribute(sourceAttr)) source.setAttribute(sourceAttr, '')
    const kind = isPR ? 'review' : 'code'
    if (page.getAttribute(pageAttr) !== kind) page.setAttribute(pageAttr, kind)
    if (!panel.hasAttribute(panelAttr)) panel.setAttribute(panelAttr, '')
    // Give the reveal switch a real row in both host layouts. A fixed
    // corner inside the native tree can completely cover its own controls.
    if (isPR && source.parentElement) place(source.parentElement, source)
    else if (mount.parentElement !== source) {
      // Keep GitHub's collapse button and toolbar in their original places.
      // Insert before the host file list; if its markup is unknown, prepend
      // an independent row. Only discover this anchor when entering a pane.
      let files = source.querySelector('[role="tree"]')
      while (files && files.parentElement !== source) files = files.parentElement
      place(source, files ?? source.firstChild)
    }
    const origin = mount.getBoundingClientRect()
    const bounds = [left - origin.left, top - origin.top, right - left, bottom - top]
    ;['left', 'top', 'width', 'height'].forEach((key, index) => {
      const property = '--treeglyph-column-' + key
      const value = bounds[index] + 'px'
      if (mount.style.getPropertyValue(property) !== value) mount.style.setProperty(property, value)
    })
    select(kind)
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update)
  }
  const resize = new ResizeObserver(schedule)
  const mutations = new MutationObserver(records => {
    if (records.some(record => !mount.contains(record.target) || record.attributeName === panelAttr)) schedule()
  })
  mutations.observe(document, { subtree: true, childList: true, attributes: true,
    attributeFilter: [pageAttr, panelAttr, sourceAttr, 'id', 'class', 'style', 'hidden', 'inert', 'aria-hidden', 'app-name', 'data-target'] })
  window.addEventListener('resize', schedule)
  document.addEventListener('scroll', schedule, { capture: true, passive: true })
  document.addEventListener('turbo:load', schedule)
  document.addEventListener('pjax:end', schedule)
  window.addEventListener('popstate', schedule)
  update()
  return () => {
    mutations.disconnect()
    resize.disconnect()
    window.removeEventListener('resize', schedule)
    document.removeEventListener('scroll', schedule, true)
    document.removeEventListener('turbo:load', schedule)
    document.removeEventListener('pjax:end', schedule)
    window.removeEventListener('popstate', schedule)
    cancelAnimationFrame(frame)
    release('ordinary')
  }
}

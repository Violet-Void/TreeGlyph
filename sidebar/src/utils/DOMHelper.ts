/**
 * this helper helps manipulating DOM
 */

import { platformName } from 'platforms'
import { $ } from './$'
import { Config } from './config/helper'

export const rootElementID = 'treeglyph-root'
export const treeglyphDescriptionTarget = document.documentElement

// Some custom attributes added to GitHub html would be removed by GitHub when some events happen
function attachStickyAttribute(
  target: Node,
  shouldAttach: (mutation: MutationRecord) => boolean,
  attach: (mutation: MutationRecord) => void,
  mutationOptions?: MutationObserverInit,
) {
  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) if (shouldAttach(mutation)) attach(mutation)
  })

  observer.observe(target, {
    attributeOldValue: true,
    attributes: true,
    ...mutationOptions,
  })

  return () => observer.disconnect()
}

export const attachStickyDataAttribute = (
  target: HTMLElement,
  attributeName: string,
  attach: (mutation: MutationRecord) => void,
) =>
  attachStickyAttribute(target, () => !target.getAttribute(attributeName), attach, {
    attributeFilter: [attributeName],
  })

export const attachStickyStyle = (
  target: HTMLElement,
  styleName: string,
  attach: (mutation: MutationRecord) => void,
) =>
  attachStickyAttribute(
    target,
    () => !target.style.getPropertyValue(styleName), // `''` if not exist
    attach,
    { attributeFilter: ['style'] },
  )

/**
 * when treeglyph is ready, attach attribute to activate CSS selectors
 * e.g. make page's header narrower on pin sidebar
 */
const readyDataAttributeName = 'data-treeglyph-ready'
export const attachStickyTreeGlyphReadyState = () =>
  attachStickyDataAttribute(treeglyphDescriptionTarget, readyDataAttributeName, ({ oldValue }) =>
    markTreeGlyphReadyState(oldValue === 'true'),
  )
export function markTreeGlyphReadyState(ready: boolean) {
  return treeglyphDescriptionTarget.setAttribute(readyDataAttributeName, `${ready}`)
}

/**
 * indicate current platform to activate specific CSS styles
 */
const platformDataAttributeName = 'data-treeglyph-platform'
export const attachStickyTreeGlyphPlatform = () =>
  attachStickyDataAttribute(treeglyphDescriptionTarget, platformDataAttributeName, () =>
    markTreeGlyphPlatform(),
  )
export function markTreeGlyphPlatform() {
  if (platformName)
    return treeglyphDescriptionTarget.setAttribute(platformDataAttributeName, platformName)
}

/**
 * if should show treeglyph, then move body right to make space for showing treeglyph
 * otherwise, hide the space
 */
const spacingAttributeName = 'data-with-treeglyph-spacing'
// Host breakpoints follow the viewport, not the narrower body left after
// pinning. Keep a tablet-width content budget; otherwise leave the pinned
// panel as an explicitly dismissible overlay. This is not a saved setting.
const minHostWidth = 768
export function reservePinnedSpace(panel: HTMLElement, placement: Config['sidebarPlacement']) {
  let space: Config['sidebarPlacement'] | false = false
  const restore = () => {
    const value = String(space)
    if (treeglyphDescriptionTarget.getAttribute(spacingAttributeName) !== value)
      treeglyphDescriptionTarget.setAttribute(spacingAttributeName, value)
  }
  let frame: number | undefined
  let settledLayoutWidth: number
  function queueMeasure() {
    if (frame === undefined) frame = requestAnimationFrame(() => {
      frame = undefined
      measure()
    })
  }
  // Retry a rejected gutter on host changes, but never observe the entire page
  // on a normal desktop or a window too narrow even without a scrollbar.
  function isHostNode(target: Node) {
    const el = target instanceof Element ? target : target.parentElement
    return !el?.closest('#treeglyph-style-host, #treeglyph-root')
  }
  const content = new MutationObserver(records => {
    if (records.some(({ target, attributeName }) =>
      attributeName !== spacingAttributeName && !attributeName?.startsWith('data-treeglyph-') && isHostNode(target),
    )) queueMeasure()
  })
  let recovery: AbortController | null = null
  function watchContent(watch: boolean) {
    if (watch === Boolean(recovery)) return
    if (!watch) {
      recovery?.abort()
      recovery = null
      content.disconnect()
      return
    }
    recovery = new AbortController()
    content.observe(treeglyphDescriptionTarget, {
      attributes: true, childList: true, subtree: true, characterData: true,
    })
    // A descendant can settle after the last DOM edit without resizing either
    // outer box. Listen for completion instead of observing every descendant
    // or forcing a trial on every animation frame.
    const options = { capture: true, signal: recovery.signal }
    const hostChanged = ({ target }: Event) => {
      if (target instanceof Node && isHostNode(target)) queueMeasure()
    }
    // A native control can change :checked without editing an attribute or
    // starting a transition (in particular under reduced motion).
    for (const event of ['change', 'transitionend', 'animationend', 'load'])
      treeglyphDescriptionTarget.addEventListener(event, hostChanged, options)
    document.fonts?.addEventListener('loadingdone', queueMeasure, options)
  }
  function measure() {
    const width = panel.getBoundingClientRect().width
    const gap = Number.parseFloat(getComputedStyle(panel)[placement])
    const needed = minHostWidth + width + 2 * gap
    const couldFit = () => width > 0 && treeglyphDescriptionTarget.clientWidth >= needed
    const host = document.body
    let accepted = false
    if (host && couldFit()) {
      // Only a real layout can account for the host's untouched opposite
      // margin/width constraints and a scrollbar introduced by reserving.
      space = placement
      restore()
      accepted = couldFit() && host.getBoundingClientRect().width >= minHostWidth
    }
    if (!accepted) {
      space = false
      restore() // Reject an unstable trial before paint; don't poll to retry it.
    }
    settledLayoutWidth = treeglyphDescriptionTarget.clientWidth
    // A scrollbar can outlast the trial. It still limits an actual reservation,
    // but not whether the unscrolled window could regain enough space later.
    watchContent(!accepted && Boolean(host && width > 0 && window.innerWidth >= needed && host.getBoundingClientRect().width >= minHostWidth))
  }
  // With fixed outer boxes only the viewport may resize when a scrollbar
  // appears. Ignore zoom-only events and transient widths from our own trial.
  function onViewportResize() {
    if (treeglyphDescriptionTarget.clientWidth !== settledLayoutWidth) queueMeasure()
  }
  const resize = window.ResizeObserver && new ResizeObserver(queueMeasure)
  resize?.observe(panel)
  // A scrollbar can change the layout width without a window or panel resize.
  // When html has a fixed/minimum height, body content can shrink without
  // resizing html: a previously unstable fit should then get another chance.
  resize?.observe(treeglyphDescriptionTarget)
  let body = document.body
  if (body) resize?.observe(body)
  // Turbo can replace the whole body or clear our attribute while retaining
  // the same panel. Observe only html's direct children, not the host subtree.
  const sticky = new MutationObserver(() => {
    if (body !== document.body) {
      if (body) resize?.unobserve(body)
      body = document.body
      if (body) resize?.observe(body)
      queueMeasure()
    }
    restore()
  })
  sticky.observe(treeglyphDescriptionTarget, {
    attributes: true, attributeFilter: [spacingAttributeName], childList: true,
  })
  const viewport = window.visualViewport
  viewport?.addEventListener('resize', onViewportResize)
  window.addEventListener('resize', queueMeasure)
  measure()
  return () => {
    viewport?.removeEventListener('resize', onViewportResize)
    window.removeEventListener('resize', queueMeasure)
    if (frame !== undefined) cancelAnimationFrame(frame)
    resize?.disconnect()
    watchContent(false)
    sticky.disconnect()
    space = false
    restore()
  }
}

// Keep stylesheet ownership separate from the movable sidebar. Chromium
// discards CSSOM insertRule rules when their <style> loses its document
// position. The style host stays in place when the experimental panel docks.
let cachedStyleHost: HTMLDivElement | null = null
export function insertStyleMountPoint(): HTMLDivElement {
  if (!cachedStyleHost) {
    cachedStyleHost = document.getElementById('treeglyph-style-host') as HTMLDivElement | null
    if (!cachedStyleHost) {
      cachedStyleHost = document.createElement('div')
      cachedStyleHost.id = 'treeglyph-style-host'
    }
  }
  if (!cachedStyleHost.isConnected) document.body.appendChild(cachedStyleHost)
  return cachedStyleHost
}

// Turbo can replace the whole body. Reconnect both the same stylesheet host
// and the same React mount on redirect, without pulling a connected docked
// sidebar out of its live native column.
let cachedRoot: HTMLDivElement | null = null
export function insertMountPoint(): HTMLDivElement {
  const home = insertStyleMountPoint()
  if (!cachedRoot) {
    cachedRoot = document.querySelector<HTMLDivElement>(formatID(rootElementID))
    if (!cachedRoot) {
      cachedRoot = document.createElement('div')
      cachedRoot.id = rootElementID
    }
  }
  if (!cachedRoot.isConnected) home.appendChild(cachedRoot)
  return cachedRoot
}

function ensureChildMountPoint(id: string): HTMLDivElement {
  // Always look up the child WITHIN the live root, not against the document.
  // After Turbo swap, a stale child can exist in the orphaned old root with
  // the same id — querying the document would return null (or worse, find
  // an unrelated element), so we'd create a duplicate.
  const root = insertMountPoint()
  let child = root.querySelector<HTMLDivElement>(formatID(id))
  if (!child) {
    child = document.createElement('div')
    child.setAttribute('id', id)
    root.appendChild(child)
  }
  return child
}

export function insertSideBarMountPoint() {
  return ensureChildMountPoint('treeglyph-sidebar-mount-point')
}

export function insertLogoMountPoint() {
  return ensureChildMountPoint('treeglyph-logo-mount-point')
}

/**
 * content above the file navigation bar is same for all pages of the repo
 * use this function to scroll down a bit to hide them
 */
export function scrollToRepoContent() {
  const repositoryContentSelector = '.repository-content'
  // do NOT use behavior: smooth here as it will scroll horizontally
  $(repositoryContentSelector, repositoryContentElement =>
    repositoryContentElement.scrollIntoView(),
  )
}

/**
 * copy content of a DOM element to clipboard
 */
export function copyElementContent(element: Element, trimLeadingSpace?: boolean): boolean {
  window.getSelection()?.removeAllRanges()

  const range = document.createRange()
  if (trimLeadingSpace) {
    // Leading spaces can be produced by embedded DOM structures
    let realWrapper: Element | null = element
    while (realWrapper?.childElementCount === 1) realWrapper = realWrapper?.firstElementChild
    if (realWrapper?.childElementCount && realWrapper.childElementCount > 1) {
      const first = realWrapper.firstElementChild
      const last = realWrapper.lastElementChild
      if (first && last) {
        range.selectNode(first)
        range.setEndAfter(last)
      }
    }
  } else {
    range.selectNode(element)
  }

  window.getSelection()?.addRange(range)
  const isCopySuccessful = document.execCommand('copy')
  window.getSelection()?.removeAllRanges()
  return isCopySuccessful
}

export function findNodeElement(node: TreeNode, rootElement: HTMLElement): HTMLElement | null {
  const nodeElement = rootElement.querySelector(`a[href="${node.url}"]`)
  if (nodeElement instanceof HTMLElement) return nodeElement
  return null
}

export function setCSSVariable(name: string, value: string | undefined, element: HTMLElement) {
  if (value === undefined) element.style.removeProperty(name)
  else element.style.setProperty(name, value)
}

const treeglyphWidthVariable = '--treeglyph-width'
export const attachStickyTreeGlyphWidthCSSVariable = (getLatestSize: () => number) =>
  attachStickyStyle(treeglyphDescriptionTarget, treeglyphWidthVariable, () => {
    setTreeGlyphWidthCSSVariable(getLatestSize())
  })
export const setTreeGlyphWidthCSSVariable = (size: number) => {
  setCSSVariable(treeglyphWidthVariable, `${size}px`, treeglyphDescriptionTarget)
}

export function formatID(id: string) {
  return `#${id}`
}

export function formatClass(className: string) {
  return `.${className}`
}

export function parseIntFromElement(e: HTMLElement): number {
  return parseInt((e.innerText || '').replace(/[^0-9]/g, ''))
}

export function cancelEvent(e: Event | React.BaseSyntheticEvent): void {
  e.stopPropagation()
  e.preventDefault()
}

export function onEnterKeyDown<E extends HTMLElement>(
  e: React.KeyboardEvent<E>,
  callback: (e: React.KeyboardEvent<E>) => void,
) {
  if (e.key === 'Enter') callback(e)
}

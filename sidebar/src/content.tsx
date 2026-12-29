import { TreeGlyph } from 'components/TreeGlyph'
import { IN_PRODUCTION_MODE } from 'env'
import { platformName } from 'platforms'
import React, { useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import { insertMountPoint, insertSideBarMountPoint } from 'utils/DOMHelper'
import { useAfterRedirect } from 'utils/hooks/useFastRedirect'
import { waitForNext } from 'utils/waitForNextEvent'
import './content.scss'

const renderReact = () => {
  const mountPoint = insertSideBarMountPoint()
  const MountPointWatcher = () => {
    // Turbo replaces <body> outright on cross-page navigation; the
    // treeglyph-root element (and the mountPoint inside it) get detached
    // with the old body. `insertMountPoint` returns a cached reference
    // and re-attaches it to the current body when orphaned, so calling
    // it on every redirect is sufficient to keep the whole subtree
    // — sidebar mount point, logo mount point, and styled-components'
    // <style> tags — anchored under the live document.
    useAfterRedirect(useCallback(() => void insertMountPoint(), []))
    return null
  }
  const root = createRoot(mountPoint)
  root.render(
    <>
      <MountPointWatcher />
      <TreeGlyph />
    </>,
  )

  return () => {
    root.unmount()
  }
}

// injects a copy of stylesheets so that other extensions(e.g. dark reader) could read
// resolves when style is loaded to prevent render without proper styles
const injectStyles = (url: string) =>
  new Promise<() => void>(resolve => {
    const linkElement = document.createElement('link')
    linkElement.setAttribute('rel', 'stylesheet')
    linkElement.setAttribute('href', url)
    const unload = () => {
      linkElement.remove()
    }
    linkElement.onload = () => resolve(unload)
    document.head.appendChild(linkElement)
  })

const TreeGlyphExclusiveEventType = 'TREEGLYPH_EXCLUSIVE_EVENT'
const TreeGlyphMountedEventType = 'TREEGLYPH_MOUNTED_EVENT'

const requested = Symbol.for('treeglyph:sidebar-document')
const painter = Symbol.for('treeglyph:paint-sidebar')
const scope = globalThis as typeof globalThis & { [requested]?: Document; [painter]?: () => void }
function mountSidebar() {
  if (!platformName || scope[requested] === document) return
  scope[requested] = document
  scope[painter]?.()
  Promise.resolve()
    .then(() =>
      document.readyState === 'loading' ? waitForNext.documentEvent('DOMContentLoaded') : null,
    )
    .then(() =>
      Promise.all([
        injectStyles(browser.runtime.getURL('sidebar/content.css')),
        renderReact(),
      ]).then(
        ([unmountStyles, unmountReact]) =>
          () =>
            Promise.all([unmountStyles(), unmountReact()]),
      ),
    )
    .then(unmount => {
      document.dispatchEvent(new CustomEvent(TreeGlyphMountedEventType))
      if (IN_PRODUCTION_MODE) {
        waitForNext.documentEvent(TreeGlyphExclusiveEventType).then(unmount)
      } else {
        waitForNext
          .documentEvent(TreeGlyphMountedEventType)
          .then(() => document.dispatchEvent(new CustomEvent(TreeGlyphExclusiveEventType)))
      }
    })
}

// A transient preference-read failure must not guess that the user opted in.
// Keep the check available to our own tab receiver, including a single queued
// retry when a recovery message races the outstanding read.
const mountCheck = Symbol.for('treeglyph:check-sidebar-mount')
const gates = globalThis as typeof globalThis & {
  [mountCheck]?: { document: Document; ensure: () => void }
}
if (location.protocol === 'https:' && location.hostname === 'github.com') {
  if (gates[mountCheck]?.document !== document) {
    let settled = false
    let reading = false
    let queued = false
    const ensure = () => {
      if (settled || gates[mountCheck]?.document !== document) return
      if (reading) {
        queued = true
        return
      }
      reading = true
      void Promise.resolve()
        .then(() => browser.storage.local.get({ treeglyphGithubSidebar: true }))
        .then(
          config => {
            reading = false
            settled = true
            if (config.treeglyphGithubSidebar !== false) mountSidebar()
          },
          () => {
            reading = false
            const retry = queued
            queued = false
            if (retry) ensure()
          },
        )
    }
    gates[mountCheck] = { document, ensure }
  }
  gates[mountCheck]?.ensure()
} else {
  mountSidebar()
}

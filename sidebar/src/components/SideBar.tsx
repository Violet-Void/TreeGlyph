import { PinIcon } from '@primer/octicons-react'
import { Box, Button, Checkbox, Popover, Text } from '@primer/react'
import { AccessDeniedDescription } from 'components/AccessDeniedDescription'
import { CollapsePanelIcon } from 'components/TreeChevron'
import { FileExplorer } from 'components/FileExplorer'
import { Footer } from 'components/Footer'
import { MetaBar } from 'components/MetaBar'
import { Portal } from 'components/Portal'
import { ToggleShowButton } from 'components/ToggleShowButton'
import { useConfigs } from 'containers/ConfigsContext'
import { platform, platformName } from 'platforms'
import type { NativeColumnMode } from 'platforms/platform'
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { IIFC } from 'react-iifc'
import { Config } from 'utils/config/helper'
import { cx } from 'utils/cx'
import * as DOMHelper from 'utils/DOMHelper'
import * as features from 'utils/features'
import { formatWithShortcut } from 'utils/general'
import { useAfterRedirect, usePJAXAPI } from 'utils/hooks/useFastRedirect'
import { useLoadedContext } from 'utils/hooks/useLoadedContext'
import { ResizeState } from 'utils/hooks/useResizeHandler'
import { useStateIO } from 'utils/hooks/useStateIO'
import { SideBarErrorContext } from '../containers/ErrorContext'
import { SideBarStateContext } from '../containers/SideBarState'
import { Theme } from '../containers/Theme'
import { useOnShortcutPressed } from '../utils/hooks/useOnShortcutPressed'
import { FocusTarget } from './FocusTarget'
import { LoadingIndicator } from './LoadingIndicator'
import { RoundIconButton } from './RoundIconButton'
import { SettingsBarContent } from './settings/SettingsBar'
import { keyboardNavRef, SidebarContext } from './SidebarContext'
import { SideBarResizeHandler } from './SideBarResizeHandler'

const floatDismissDelayMs = 700
const activeFloatFocusSelector = [
  ':read-write:focus',
  '.file-explorer:focus-visible',
  '.file-explorer :focus-visible',
  '#treeglyph-sidebar-settings :focus-visible',
].join(', ')
const settingsCloseSelector = '#treeglyph-sidebar-settings [aria-label="Close settings"]'

export function SideBar() {
  usePJAXAPI()
  platform.usePlatformHooks?.()
  useMarkTreeGlyphGlobalAttributes()

  const error = useLoadedContext(SideBarErrorContext).value

  const [showCollapseHint, setShowCollapseHint] = useState(false)
  const onAutoCollapseByNativeTree = useCallback(() => setShowCollapseHint(true), [])
  // If a keyboard-driven navigation is what (re)mounted us — see keyboardNavRef
  // — the rebuilt tree should immediately reclaim focus, so seed the pending
  // target instead of starting null and losing focus to the body.
  const pendingFocusTarget = useStateIO<FocusTarget>(keyboardNavRef.current ? 'files' : null)
  // keyboardNavRef is a module-level singleton (see SidebarContext) so it
  // survives the SideBar remount that a cross-context navigation triggers.
  // Clear it as soon as the user touches the mouse, so mouse-driven file opens
  // auto-collapse as before. Also clear it on a keydown OUTSIDE the sidebar:
  // that means the user's keyboard attention left the tree (e.g. activating a
  // host-page link or hotkey), so the next navigation is no longer tree-driven
  // and auto-collapse must apply again — without this, one keyboard file-open
  // would suppress auto-collapse indefinitely for keyboard-only users.
  // Keydowns inside the sidebar (arrowing, search) keep the session alive.
  useEffect(() => {
    const clear = () => (keyboardNavRef.current = false)
    const clearOnOutsideKeydown = (event: KeyboardEvent) => {
      const { target } = event
      if (target instanceof Element && target.closest('.treeglyph-side-bar')) return
      clear()
    }
    document.addEventListener('mousedown', clear, true)
    document.addEventListener('keydown', clearOnOutsideKeydown, true)
    return () => {
      document.removeEventListener('mousedown', clear, true)
      document.removeEventListener('keydown', clearOnOutsideKeydown, true)
    }
  }, [])
  const configContext = useConfigs()
  const panelRef = useRef<HTMLDivElement>(null)
  const preferColumn = Boolean(configContext.value.useNativeCodeColumn && platform.watchNativeColumn)
  const [columnMode, setColumnMode] = useState<NativeColumnMode>('ordinary')
  const docked = preferColumn && (columnMode === 'code' || columnMode === 'review')
  useLayoutEffect(() => {
    if (preferColumn && panelRef.current)
      return platform.watchNativeColumn?.(panelRef.current, setColumnMode)
  }, [preferColumn])
  const [shouldExpand, setShouldExpand, toggleShowSideBar, toggleDockMode] = useShouldExpand(
    preferColumn ? columnMode : 'ordinary',
    onAutoCollapseByNativeTree,
    keyboardNavRef,
    pendingFocusTarget.onChange,
  )
  // The hint only makes sense while the bar is collapsed; drop it on expand.
  useEffect(() => {
    if (shouldExpand) setShowCollapseHint(false)
  }, [shouldExpand])
  const [showSettings, setShowSettings] = useState(false)
  const reviewDrawer = preferColumn && columnMode === 'review-drawer'
  usePinnedHostSpacing(panelRef, shouldExpand && !docked && !reviewDrawer)
  const requestedFocus = useRef<'panel' | 'reveal' | null>(null)
  const toggleFromPanel = useCallback(() => {
    if (shouldExpand && (docked || reviewDrawer)) requestedFocus.current = 'reveal'
    toggleShowSideBar()
  }, [shouldExpand, docked, reviewDrawer, toggleShowSideBar])
  useFocusSidebarOnExpand(shouldExpand)

  const blockLeaveRef = useRef(false)
  const { sidebarToggleMode, shortcut, sidebarPlacement: placement } = configContext.value
  const floatDismissTimer = useRef<number | undefined>(undefined)
  const cancelFloatDismiss = useCallback(() => {
    window.clearTimeout(floatDismissTimer.current)
    floatDismissTimer.current = undefined
  }, [])
  // Brief excursions over the inset border or nearby page must not close the
  // tree. Cancel a pending dismissal on re-entry, new focus, resize or a change of mode,
  // position, visibility or context (including unmount).
  useLayoutEffect(() => cancelFloatDismiss, [
    cancelFloatDismiss, shouldExpand, sidebarToggleMode, docked, columnMode, placement, setShouldExpand,
  ])
  const scheduleFloatDismiss = useCallback(() => {
    cancelFloatDismiss()
    if (!shouldExpand || blockLeaveRef.current || sidebarToggleMode !== 'float' || docked) return
    floatDismissTimer.current = window.setTimeout(() => {
      floatDismissTimer.current = undefined
      // A focused editor or keyboard-driven tree/settings control won't emit a
      // new focus event on pointer exit. Incidental button focus isn't editing.
      if (!blockLeaveRef.current && !panelRef.current?.querySelector(activeFloatFocusSelector))
        setShouldExpand(false)
    }, floatDismissDelayMs)
  }, [cancelFloatDismiss, shouldExpand, sidebarToggleMode, docked, setShouldExpand])
  const onResizeStateChange = useCallback((state: ResizeState) => {
    blockLeaveRef.current = state === 'resizing'
    if (blockLeaveRef.current) cancelFloatDismiss()
  }, [cancelFloatDismiss])

  const sidebarContextValue = useMemo(
    () => ({ pendingFocusTarget, keyboardNavRef }),
    [pendingFocusTarget],
  )

  const collapsed = Boolean(error || !shouldExpand)
  const state = useLoadedContext(SideBarStateContext).value
  const authUnavailable = state === 'error-due-to-auth'
  const [recoveryOpen, setRecoveryOpen] = useState(false)
  const closeTreeRef = useRef<HTMLButtonElement>(null)
  const canRecover = preferColumn && authUnavailable
  const showRecovery = docked && canRecover && recoveryOpen
  // A remembered expansion does not mean the panel is visible: on failure
  // the native tree stays in charge until the user explicitly opens recovery.
  const expandedForToggle = shouldExpand && (!docked || !authUnavailable || showRecovery)
  const openAccessSettings = useCallback(() => {
    if (expandedForToggle && showSettings) {
      // The search shortcut can be pressed on the host while recovery is
      // already open. No render is pending to carry focus into it this time.
      if (!document.activeElement?.closest('#treeglyph-sidebar-settings'))
        panelRef.current?.querySelector<HTMLButtonElement>(settingsCloseSelector)?.focus({ preventScroll: true })
      return
    }
    requestedFocus.current = 'panel'
    setRecoveryOpen(true)
    setShowSettings(true)
    // Opening settings in a visible pin is not a new expansion preference.
    if (!shouldExpand) setShouldExpand(true)
  }, [expandedForToggle, showSettings, shouldExpand, setShouldExpand])
  const setFocusTarget = pendingFocusTarget.onChange
  const openFromShortcut = useCallback((target: 'files' | 'search') => {
    // Explicit keyboard entry supersedes the earlier pointer departure.
    cancelFloatDismiss()
    if (canRecover) {
      openAccessSettings()
      return
    }
    setShowSettings(false)
    if (!expandedForToggle) setShouldExpand(true)
    setFocusTarget(target)
  }, [cancelFloatDismiss, canRecover, expandedForToggle, openAccessSettings, setShouldExpand, setFocusTarget])
  useShowSidebarKeyboard(expandedForToggle, toggleFromPanel, openFromShortcut)
  useEffect(() => {
    if (!authUnavailable || collapsed) setRecoveryOpen(false)
  }, [authUnavailable, collapsed])
  useLayoutEffect(() => {
    // During float exit the panel is still painted, but must immediately
    // leave the keyboard/accessibility tree and give the native UI back.
    if (panelRef.current) panelRef.current.inert = collapsed
    if (!collapsed && !preferColumn) return platform.markNativeCodeTreeParts?.()
  }, [collapsed, preferColumn])
  const gearRef = useRef<HTMLButtonElement>(null)
  const treeRef = useRef<HTMLDivElement>(null)
  const toggleSettings = useCallback(() => setShowSettings(open => !open), [])
  const closeSettings = useCallback(() => {
    setShowSettings(false)
    gearRef.current?.focus()
  }, [])
  // SearchBar consumes pending focus in a passive effect. Restore interactivity
  // during layout first when the search shortcut dismisses settings.
  useLayoutEffect(() => {
    if (treeRef.current) treeRef.current.inert = showSettings
  }, [showSettings])

  // The return switch disappears and recovery may open from an inert,
  // remembered collapse. Move focus only after an *explicit* open and only
  // once the requested destination is actually interactive.
  useLayoutEffect(() => {
    const request = requestedFocus.current
    if (!request) return
    if (collapsed && request === 'panel') {
      requestedFocus.current = null
      return
    }
    let target: HTMLButtonElement | null | undefined
    if ((request === 'reveal' && collapsed) ||
      (request === 'panel' && docked && authUnavailable && !showRecovery)) {
      target = panelRef.current?.closest('#treeglyph-root')?.querySelector('.treeglyph-toggle-show-button')
    } else if (!collapsed && request === 'panel' && showSettings) {
      // A collapsed drawer can retain its settings page. The underlying tree
      // controls stay inert until the user actually leaves settings.
      target = panelRef.current?.querySelector(settingsCloseSelector)
    } else if (!collapsed && request === 'panel' && (!docked || state === 'tree-rendered')) {
      target = closeTreeRef.current
    }
    if (target) {
      target.focus({ preventScroll: true })
      if (document.activeElement === target) requestedFocus.current = null
    }
  }, [showSettings, collapsed, showRecovery, authUnavailable, docked, columnMode, state])

  const returnToNative = useRef(false)
  useEffect(() => {
    if (!returnToNative.current || !collapsed) return
    returnToNative.current = false
    platform.focusNativeReviewNavigation?.()
  }, [collapsed])

  return (
    <Theme>
      <ToggleShowButtonWrapper
        shouldExpand={expandedForToggle}
        nativeSwitch={docked}
        reviewDrawer={reviewDrawer}
        setShouldExpand={setShouldExpand}
        recovery={canRecover}
        toggleShowSideBar={() => {
          if (canRecover && !expandedForToggle) {
            openAccessSettings()
          } else {
            requestedFocus.current = !shouldExpand && (docked || reviewDrawer) ? 'panel' : null
            toggleShowSideBar()
          }
        }}
        showCollapseHint={showCollapseHint}
        dismissCollapseHint={() => setShowCollapseHint(false)}
      />
      <SidebarContext.Provider value={sidebarContextValue}>
        <div className={'treeglyph-side-bar'}>
          <div
            ref={panelRef}
            data-treeglyph-column-recovery={showRecovery ? '' : undefined}
            className={cx(
              'treeglyph-side-bar-body-wrapper',
              `toggle-mode-${sidebarToggleMode}`,
              `placement-${docked ? 'left' : placement}`,
              { collapsed },
            )}
            onMouseEnter={cancelFloatDismiss}
            onMouseLeave={scheduleFloatDismiss}
            onFocusCapture={cancelFloatDismiss}
            onBlurCapture={({ currentTarget, relatedTarget }) => {
              // If the pointer is still outside, leaving by focus gets a fresh grace period.
              if (!currentTarget.contains(relatedTarget) && !currentTarget.matches(':hover'))
                scheduleFloatDismiss()
            }}
          >
            {features.resize && !docked && placement === 'right' && (
              <SideBarResizeHandler onResizeStateChange={onResizeStateChange} />
            )}
            <div className={'treeglyph-side-bar-body'}>
              <div className="treeglyph-panel-pages">
                <div ref={treeRef} className={'treeglyph-side-bar-content'}>
                  <div className={'header'}>
                    <div className={'side-bar-position-controls'}>
                      {docked && columnMode === 'review' ? (
                        <button ref={closeTreeRef} className="treeglyph-native-files" type="button" aria-label="Show GitHub file tree"
                          title="Show GitHub's file filter and navigation"
                          onClick={() => {
                            returnToNative.current = true
                            setShouldExpand(false)
                          }}>
                          GitHub files
                        </button>
                      ) : (docked || reviewDrawer || sidebarToggleMode === 'persistent') && (
                        <RoundIconButton
                          ref={closeTreeRef}
                          icon={CollapsePanelIcon}
                          aria-label={formatWithShortcut('Collapse sidebar', shortcut)}
                          onClick={toggleFromPanel}
                        />
                      )}
                      {!docked && !reviewDrawer && platformName !== 'Gitee' && (
                        <RoundIconButton
                          icon={PinIcon}
                          aria-label={'Toggle sidebar dock mode between float and persistent'}
                          iconColor={sidebarToggleMode === 'persistent' ? 'fg.default' : undefined}
                          sx={{
                            transform: 'rotateY(180deg)',
                          }}
                          onClick={toggleDockMode}
                        />
                      )}
                    </div>
                    <MetaBar />
                  </div>
                  <IIFC>
                    {() => {
                      switch (state) {
                        case 'getting-access-token':
                          return <LoadingIndicator text={'Getting access token...'} />
                        case 'after-getting-access-token':
                        case 'meta-loading':
                          return <LoadingIndicator text={'Fetching repo meta...'} />
                        case 'error-due-to-auth':
                          return <AccessDeniedDescription />
                        case 'meta-loaded':
                        case 'tree-loading':
                        case 'tree-rendering':
                        case 'tree-rendered':
                          return <FileExplorer />
                      }
                    }}
                  </IIFC>
                </div>
                {showSettings && <SettingsBarContent toggleShow={closeSettings} />}
              </div>
              <Footer
                gearRef={gearRef}
                showSettings={showSettings}
                toggleShowSettings={toggleSettings}
              />
            </div>
            {features.resize && !docked && placement === 'left' && (
              <SideBarResizeHandler onResizeStateChange={onResizeStateChange} />
            )}
          </div>
        </div>
      </SidebarContext.Provider>
    </Theme>
  )
}

function ToggleShowButtonWrapper({
  shouldExpand,
  setShouldExpand,
  toggleShowSideBar,
  recovery,
  nativeSwitch,
  reviewDrawer,
  showCollapseHint,
  dismissCollapseHint,
}: {
  shouldExpand: boolean
  setShouldExpand: (expanded: boolean) => void
  toggleShowSideBar: () => void
  recovery: boolean
  nativeSwitch: boolean
  reviewDrawer: boolean
  showCollapseHint: boolean
  dismissCollapseHint: () => void
}) {
  const logoContainerElement = useLogoContainerElement()
  const { sidebarToggleMode, sidebarPlacement } = useConfigs().value
  const opensOnHover = sidebarToggleMode === 'float' && !nativeSwitch && !reviewDrawer
  return (
    <Portal into={logoContainerElement}>
      <ToggleShowButton
        hidden={shouldExpand}
        label={recovery && !opensOnHover ? 'Open TreeGlyph access settings' : nativeSwitch ? 'Open TreeGlyph file tree' : undefined}
        nativeSwitch={nativeSwitch}
        onHover={opensOnHover ? () => setShouldExpand(true) : undefined}
        onClick={toggleShowSideBar}
      >
        {showCollapseHint && !shouldExpand && (
          <CollapseHintPopover placement={sidebarPlacement} dismiss={dismissCollapseHint} />
        )}
      </ToggleShowButton>
    </Portal>
  )
}

function CollapseHintPopover({
  placement,
  dismiss,
}: {
  placement: Config['sidebarPlacement']
  dismiss: () => void
}) {
  const configContext = useConfigs()
  const onRight = placement === 'right'
  return (
    <Popover
      open
      caret={onRight ? 'right-top' : 'left-top'}
      sx={{
        position: 'absolute',
        top: 0,
        ...(onRight ? { right: '100%', mr: 2 } : { left: '100%', ml: 2 }),
      }}
    >
      <Popover.Content
        className={'treeglyph-collapse-hint'}
        sx={{ width: 232, padding: 2, fontSize: 0 }}
      >
        <Text as="p" sx={{ mt: 0, mb: 2 }}>
          TreeGlyph collapsed because GitHub&apos;s own file tree is showing. Click the TreeGlyph button to
          reopen it.
        </Text>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box as="label" sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: 0 }}>
            <Checkbox
              className={'treeglyph-collapse-hint-never'}
              onChange={e => {
                if (e.target.checked) {
                  configContext.onChange({ neverShowSidebarAutoCollapseHint: true })
                  dismiss()
                }
              }}
            />
            Don&apos;t show again
          </Box>
          <Button className={'treeglyph-collapse-hint-dismiss'} size="small" onClick={dismiss}>
            Dismiss
          </Button>
        </Box>
      </Popover.Content>
    </Popover>
  )
}

function useFocusSidebarOnExpand(shouldExpand: boolean) {
  useEffect(() => {
    // prevent keeping focus within TreeGlyph
    if (!shouldExpand && document.activeElement?.closest('.treeglyph-side-bar-body-wrapper'))
      document.body.focus()
  }, [shouldExpand])
}

function useMarkTreeGlyphGlobalAttributes() {
  useEffect(() => {
    const detach = DOMHelper.attachStickyTreeGlyphPlatform()
    DOMHelper.markTreeGlyphPlatform()
    return () => detach()
  }, [])
  useEffect(() => {
    const detach = DOMHelper.attachStickyTreeGlyphReadyState()
    DOMHelper.markTreeGlyphReadyState(true)
    return () => {
      detach()
      DOMHelper.markTreeGlyphReadyState(false)
    }
  }, [])
}

function useLogoContainerElement() {
  const [logoContainerElement, setLogoContainerElement] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setLogoContainerElement(DOMHelper.insertLogoMountPoint())
  }, [])
  return logoContainerElement
}

function usePinnedHostSpacing(panel: React.RefObject<HTMLDivElement>, expanded: boolean) {
  const { sidebarToggleMode, sidebarPlacement } = useConfigs().value
  useLayoutEffect(() => {
    if (expanded && sidebarToggleMode === 'persistent' && panel.current)
      return DOMHelper.reservePinnedSpace(panel.current, sidebarPlacement)
  }, [expanded, panel, sidebarToggleMode, sidebarPlacement])
}

const getDerivedExpansion = ({
  intelligentToggle,
  sidebarToggleMode,
  deferToNativeFileTree,
}: Pick<Config, 'intelligentToggle' | 'sidebarToggleMode' | 'deferToNativeFileTree'>) =>
  sidebarToggleMode === 'persistent'
    ? intelligentToggle === null // auto-expand checked
      ? platform.shouldExpandSideBar(deferToNativeFileTree)
      : intelligentToggle // read saved expand state
    : false // do not expand in float mode

function useGetDerivedExpansion() {
  const { intelligentToggle, sidebarToggleMode, deferToNativeFileTree } = useConfigs().value
  return useCallback(
    () => getDerivedExpansion({ intelligentToggle, sidebarToggleMode, deferToNativeFileTree }),
    [intelligentToggle, sidebarToggleMode, deferToNativeFileTree],
  )
}

// A fragment selects a line or diff on the same page; it is not a new expansion policy.
const expansionPage = () => location.pathname + location.search

function useUpdateExpansionAfterRedirect(
  enabled: boolean,
  openPinPage: React.MutableRefObject<string | null>,
  update: (shouldExpand: boolean) => void,
  onAutoCollapseByNativeTree?: () => void,
  keyboardNavRef?: React.MutableRefObject<boolean>,
  setPendingFocusTarget?: (target: FocusTarget) => void,
) {
  const {
    intelligentToggle,
    sidebarToggleMode,
    neverShowSidebarAutoCollapseHint,
    deferToNativeFileTree,
  } = useConfigs().value
  const updateForCurrentLocation = useCallback(() => {
    if (!enabled) return
    // check and update expand state if pinned and auto-expand checked
    if (sidebarToggleMode === 'persistent') {
      if (openPinPage.current !== expansionPage()) openPinPage.current = null
      let shouldExpand = openPinPage.current !== null || getDerivedExpansion({
        intelligentToggle,
        sidebarToggleMode,
        deferToNativeFileTree,
      })
      // The user is keyboard-navigating the tree and just opened this file.
      // Two independent things can drop focus out of the tree across the
      // redirect, so we counter both:
      //   1. Collapse — if the destination would auto-collapse (e.g. it shows
      //      GitHub's own file tree), `useFocusSidebarOnExpand` runs
      //      document.body.focus() on the way out. Keep the bar expanded so
      //      that never fires.
      //   2. Remount — a cross-context navigation changes the committed repo
      //      meta, which makes RepoContextWrapper flash its `disabled` state
      //      and tear down then rebuild SideBar. Re-arm the focus target so
      //      the rebuilt tree refocuses itself. This must run regardless of
      //      `shouldExpand`, otherwise a non-collapsing remount silently
      //      loses focus. (The remount itself re-seeds expand/focus from
      //      keyboardNavRef on mount; this branch covers the no-remount path.)
      // keyboardNavRef is a module singleton (see SidebarContext) so it stays
      // set across the several redirect events one navigation emits
      // (turbo:load + polling) and across the remount, and is only cleared
      // when the user switches to the mouse, so mouse-driven opens collapse
      // as before.
      if (keyboardNavRef?.current) {
        if (!shouldExpand) shouldExpand = true
        setPendingFocusTarget?.('files')
      }
      update(shouldExpand)
      // Auto-expand was on but we stayed collapsed because the host site is
      // showing its own file tree — surface a one-time hint so the silent
      // collapse isn't confusing.
      if (
        !shouldExpand &&
        intelligentToggle === null &&
        !neverShowSidebarAutoCollapseHint &&
        platform.isSideBarCollapsedByNativeFileTree?.(deferToNativeFileTree)
      ) {
        onAutoCollapseByNativeTree?.()
      }
    }
  }, [
    enabled,
    openPinPage,
    update,
    sidebarToggleMode,
    intelligentToggle,
    neverShowSidebarAutoCollapseHint,
    deferToNativeFileTree,
    onAutoCollapseByNativeTree,
    keyboardNavRef,
    setPendingFocusTarget,
  ])

  // Explicit preference or presentation changes supersede a pin retained on this page.
  useEffect(() => { openPinPage.current = null }, [enabled, intelligentToggle, deferToNativeFileTree, openPinPage])
  // `turbo:load` can fire before this component registers its redirect
  // listener on an initial page load. Derive the same state once on mount so
  // initial rendering cannot miss native-tree auto-collapse (and its hint).
  // Later navigations continue to use the redirect hook.
  useEffect(updateForCurrentLocation, [updateForCurrentLocation])
  useAfterRedirect(updateForCurrentLocation)
}

function useShouldExpand(
  columnMode: NativeColumnMode,
  onAutoCollapseByNativeTree?: () => void,
  keyboardNavRef?: React.MutableRefObject<boolean>,
  setPendingFocusTarget?: (target: FocusTarget) => void,
) {
  const getDerivedExpansion = useGetDerivedExpansion()
  const error = useLoadedContext(SideBarErrorContext).value
  // When a keyboard-driven navigation remounts us, the destination may be a
  // page that would normally auto-collapse (e.g. a blob showing GitHub's own
  // file tree). Start expanded anyway so focus can stay in the tree; the user
  // is mid-keyboard-navigation. keyboardNavRef survives the remount because it
  // is a module singleton (see SidebarContext).
  const [normalOpen, setNormalOpen] = useState(() =>
    keyboardNavRef?.current ? true : getDerivedExpansion(),
  )
  // Review pages have their own transient presentation. Never rewrite a
  // user's ordinary pin, saved side, or remembered expansion to open the
  // native view or reveal a drawer next to a full-width conversation/diff.
  const { value: { sidebarToggleMode, intelligentToggle, deferToNativeFileTree }, onChange } = useConfigs()
  const review = columnMode === 'review' || columnMode === 'review-drawer'
  const context = review ? columnMode + location.pathname : ''
  const autoReview = columnMode === 'review' && sidebarToggleMode === 'persistent' &&
    (intelligentToggle ?? deferToNativeFileTree !== true)
  const [override, setOverride] = useState<boolean | null>(null)
  useLayoutEffect(() => setOverride(null), [context])
  const reviewOpen = override ?? autoReview
  const shouldExpand = review ? reviewOpen : normalOpen
  const openPinPage = useRef<string | null>(null)
  const toggleDockMode = () => {
    const pinning = sidebarToggleMode === 'float'
    // Remember the explicit action, not every config transition into persistent mode.
    openPinPage.current = pinning && shouldExpand && !error ? expansionPage() : null
    onChange({ sidebarToggleMode: pinning ? 'persistent' : 'float' })
  }
  const setShouldExpand = useCallback((open: boolean) => {
    // A fatal panel cannot open or close. Keep the last real choice intact.
    if (error) return
    openPinPage.current = null
    if (review) {
      setOverride(open)
    } else {
      setNormalOpen(open)
      // Only a deliberate change to the persistent panel remembers a manual
      // preference. Hover, navigation and changing mode must not overwrite it.
      if (sidebarToggleMode === 'persistent' && intelligentToggle !== null && intelligentToggle !== open)
        onChange({ intelligentToggle: open })
    }
  }, [error, review, sidebarToggleMode, intelligentToggle, onChange])
  const toggleShowSideBar = useCallback(() => setShouldExpand(!shouldExpand), [setShouldExpand, shouldExpand])

  const $shouldExpand = error ? false : shouldExpand
  useUpdateExpansionAfterRedirect(
    !review,
    openPinPage,
    setNormalOpen,
    onAutoCollapseByNativeTree,
    keyboardNavRef,
    setPendingFocusTarget,
  )

  return [$shouldExpand, setShouldExpand, toggleShowSideBar, toggleDockMode] as const
}

function useShowSidebarKeyboard(
  expanded: boolean,
  closeSidebar: () => void,
  openSidebarAt: (target: 'files' | 'search') => void,
) {
  const config = useConfigs().value

  useOnShortcutPressed(
    config.shortcut,
    useCallback(
      e => {
        DOMHelper.cancelEvent(e)
        if (expanded) closeSidebar()
        else openSidebarAt('files')
      },
      [expanded, closeSidebar, openSidebarAt],
    ),
  )

  useOnShortcutPressed(
    config.focusSearchInputShortcut,
    useCallback(
      e => {
        DOMHelper.cancelEvent(e)
        openSidebarAt('search')
      },
      [openSidebarAt],
    ),
  )
}

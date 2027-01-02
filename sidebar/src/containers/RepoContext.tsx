import { PropsWithChildren } from 'common'
import { useConfigs } from 'containers/ConfigsContext'
import { platform } from 'platforms'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAbortableEffect } from 'utils/hooks/useAbortableEffect'
import { useEffectOnSerializableUpdates } from 'utils/hooks/useEffectOnSerializableUpdates'
import { useAfterRedirect } from 'utils/hooks/useFastRedirect'
import { useHandleNetworkError } from 'utils/hooks/useHandleNetworkError'
import { useLoadedContext } from 'utils/hooks/useLoadedContext'
import { useStateIO } from 'utils/hooks/useStateIO'
import { useInspector } from './Inspector'
import { SideBarStateContext } from './SideBarState'

export const RepoContext = React.createContext<MetaData | null>(null)

export function RepoContextWrapper({ children }: PropsWithChildren) {
  const partialMetaData = usePartialMetaData()
  const metaData = useMetaData(partialMetaData)
  useInspector(
    'RepoContext',
    useMemo(
      () => ({
        partialMetaData,
        metaData,
      }),
      [partialMetaData, metaData],
    ),
  )
  const state = useLoadedContext(SideBarStateContext).value
  if (state === 'disabled') return null

  return <RepoContext.Provider value={metaData}>{children}</RepoContext.Provider>
}

function resolvePartialMetaData(): PartialMetaData | null {
  const partialMetaData = platform.resolvePartialMetaData()
  if (partialMetaData) {
    const { userName, repoName, branchName, type, pullRequestNumber } = partialMetaData
    return {
      userName,
      repoName,
      branchName,
      type: type === 'pull' ? type : undefined,
      pullRequestNumber,
    }
  }

  return null
}

type ObservedMeta = PartialMetaData & { provisionalPull?: true }
const pageRoute = () => location.pathname + location.search

function usePartialMetaData(): PartialMetaData | null {
  const $state = useLoadedContext(SideBarStateContext)
  // will be false after getting access token and trigger meta-resolve progress
  const isGettingAccessToken = $state.value === 'getting-access-token'
  // sync along URL and DOM
  const visit = useRef({ route: pageRoute(), provisional: false })
  const $partialMetaData = useStateIO<ObservedMeta | null>(isGettingAccessToken ? null : resolvePartialMetaData)
  const $committedPartialMetaData = useStateIO($partialMetaData.value)
  const setPartialMetaData = useCallback(
    (settled = false) => {
      const meta = resolvePartialMetaData()
      const route = pageRoute()
      if (settled || visit.current.route !== route) visit.current = { route, provisional: !settled }
      // The URL watcher can see the new PR before Turbo swaps in its counts,
      // diff anchors and viewed flags. Rebuild once the real page settles,
      // even if its title and number already matched. Ignore hash-only jumps.
      $partialMetaData.onChange(meta?.pullRequestNumber && visit.current.provisional
        ? { ...meta, provisionalPull: true } : meta)
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  )
  useEffect(() => {
    if (!isGettingAccessToken) setPartialMetaData()
  }, [isGettingAccessToken, setPartialMetaData])
  useAfterRedirect(useCallback(() => setPartialMetaData(true), [setPartialMetaData]), setPartialMetaData)
  useEffectOnSerializableUpdates(
    $partialMetaData.value,
    JSON.stringify,
    $committedPartialMetaData.onChange,
  )
  useEffect(() => {
    if (!$partialMetaData.value && !isGettingAccessToken) {
      $state.onChange('disabled')
    }
  }, [$partialMetaData.value]) // eslint-disable-line react-hooks/exhaustive-deps
  return $committedPartialMetaData.value
}

function useMetaData(partialMetaData: PartialMetaData | null) {
  const [metaData, changeMetaData] = useState<MetaData | null>(null)
  const changeLoadedState = useLoadedContext(SideBarStateContext).onChange
  const handleNetworkError = useHandleNetworkError()

  const { accessToken } = useConfigs().value
  const loadRepoMetaData = useCallback(
    async function loadRepoMetaData(signal: AbortSignal) {
      if (!partialMetaData) return

      const { userName, repoName } = partialMetaData
      if (!userName || !repoName) return

      changeLoadedState('meta-loading')
      let { branchName } = partialMetaData
      if (!branchName) {
        try {
          branchName = await platform.getDefaultBranchName(
            { userName, repoName },
            accessToken,
          )
        } catch (err) {
          if (signal.aborted) return
          if (err instanceof Error) return handleNetworkError(err)
          else throw err
        }
      }

      if (signal.aborted) return
      changeMetaData({
        userName,
        repoName,
        branchName,
        type: partialMetaData.type,
        pullRequestNumber: partialMetaData.pullRequestNumber,
      })
      changeLoadedState('meta-loaded')
    },
    [partialMetaData, changeLoadedState, accessToken, handleNetworkError],
  )

  const clearMetaData = useCallback(() => {
    changeLoadedState('disabled')
    changeMetaData(null)
  }, [changeLoadedState])

  useAbortableEffect(loadRepoMetaData, clearMetaData)

  return metaData
}

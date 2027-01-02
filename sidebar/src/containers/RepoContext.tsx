import { PropsWithChildren } from 'common'
import { useConfigs } from 'containers/ConfigsContext'
import { platform } from 'platforms'
import type { ProvisionalVisit } from 'platforms/platform'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAbortableEffect } from 'utils/hooks/useAbortableEffect'
import { useEffectOnSerializableUpdates } from 'utils/hooks/useEffectOnSerializableUpdates'
import { useAfterRedirect } from 'utils/hooks/useFastRedirect'
import { useHandleNetworkError } from 'utils/hooks/useHandleNetworkError'
import { useLoadedContext } from 'utils/hooks/useLoadedContext'
import { useStateIO } from 'utils/hooks/useStateIO'
import { getPageRoute } from 'utils/URLHelper'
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

function resolvePartialMetaData(provisional?: ProvisionalVisit): PartialMetaData | null {
  const partialMetaData = platform.resolvePartialMetaData(provisional)
  if (partialMetaData) {
    const { userName, repoName, branchName, type, pullRequest } = partialMetaData
    return {
      userName,
      repoName,
      branchName,
      type: type === 'pull' ? type : undefined,
      pullRequest,
    }
  }

  return null
}

function repositoryKey(meta: PartialMetaData | null) {
  return meta?.userName && meta.repoName ? `${meta.userName}/${meta.repoName}`.toLowerCase() : undefined
}

function usePartialMetaData(): PartialMetaData | null {
  const $state = useLoadedContext(SideBarStateContext)
  // will be false after getting access token and trigger meta-resolve progress
  const isGettingAccessToken = $state.value === 'getting-access-token'
  // sync along URL and DOM
  const visit = useRef({ route: getPageRoute(), provisional: false })
  const $partialMetaData = useStateIO<PartialMetaData | null>(isGettingAccessToken ? null : resolvePartialMetaData)
  const knownRepository = useRef(repositoryKey($partialMetaData.value))
  const $committedPartialMetaData = useStateIO($partialMetaData.value)
  const setPartialMetaData = useCallback(
    (settled = false) => {
      const route = getPageRoute()
      if (settled || visit.current.route !== route) visit.current = { route, provisional: !settled }
      const meta = resolvePartialMetaData(visit.current.provisional ? { knownRepository: knownRepository.current } : undefined)
      const repository = repositoryKey(meta)
      // Do not turn the destination URL/head tag into body evidence on a
      // second poll, even if an eventless visit returns to an earlier repo.
      if (!visit.current.provisional || (meta?.pullRequest && meta.branchName)) knownRepository.current = repository
      else if (knownRepository.current !== repository) knownRepository.current = undefined
      // The URL watcher can see the new PR before Turbo swaps in its counts,
      // diff anchors and viewed flags. Rebuild once the real page settles,
      // even if its title and number already matched. Ignore hash-only jumps.
      const pull = meta?.pullRequest
      if (!pull || !visit.current.provisional) return $partialMetaData.onChange(meta)
      $partialMetaData.onChange(previous => {
        // The adapter only returns a provisional title bound to this PR. If
        // it cannot verify the heading, keep a known same-PR title or its number.
        const samePR = previous?.pullRequest?.number === pull.number &&
          previous.userName === meta.userName && previous.repoName === meta.repoName
        return { ...meta, branchName: meta.branchName || (samePR && previous.branchName) || `#${pull.number}`,
          pullRequest: { ...pull, provisional: true } }
      })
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
        pullRequest: partialMetaData.pullRequest,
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

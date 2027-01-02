import { useConfigs } from 'containers/ConfigsContext'
import { platform } from 'platforms'
import { useCallback, useState } from 'react'
import { useAbortableEffect } from 'utils/hooks/useAbortableEffect'
import { useHandleNetworkError } from 'utils/hooks/useHandleNetworkError'
import { useLoadedContext } from 'utils/hooks/useLoadedContext'
import { VisibleNodesGenerator } from 'utils/VisibleNodesGenerator'
import { SideBarStateContext } from '../../../containers/SideBarState'

export function useVisibleNodesGenerator(metaData: MetaData | null) {
  const [visibleNodesGenerator, setVisibleNodesGenerator] = useState<VisibleNodesGenerator | null>(
    null,
  )

  const config = useConfigs().value
  const setStateContext = useLoadedContext(SideBarStateContext).onChange
  const handleNetworkError = useHandleNetworkError()

  // Only run when metadata or accessToken changes
  const createVNG = useCallback(
    async function createVNG(signal: AbortSignal) {
      if (!metaData) return

      setStateContext('tree-loading')
      const { userName, repoName, branchName } = metaData
      try {
        const { root: treeRoot, defer = false } = await platform.getTreeData(
          {
            branchName,
            userName,
            repoName,
          },
          '/',
          true,
          config.accessToken,
          signal,
        )
        if (signal.aborted) return
        setStateContext('tree-rendering')

        setVisibleNodesGenerator(
          new VisibleNodesGenerator({
            root: treeRoot,
            defer,
            compress: config.compressSingletonFolder,
            async getTreeData(path) {
              if (signal.aborted) return null
              try {
                const { root } = await platform.getTreeData(metaData, path, false, config.accessToken, signal)
                return signal.aborted ? null : root
              } catch (err) {
                if (!signal.aborted) {
                  if (err instanceof Error) handleNetworkError(err)
                  else throw err
                }
                return null
              }
            },
          }),
        )

        setStateContext('tree-rendered')
      } catch (err) {
        if (signal.aborted) return
        if (err instanceof Error) handleNetworkError(err)
        else throw err
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [metaData, config.accessToken],
  )

  useAbortableEffect(createVNG)

  return visibleNodesGenerator
}

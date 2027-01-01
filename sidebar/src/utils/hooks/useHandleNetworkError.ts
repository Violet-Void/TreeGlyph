import { errors, platform, platformName } from 'platforms'
import { useCallback } from 'react'
import { useLoadedContext } from 'utils/hooks/useLoadedContext'
import { SideBarErrorContext } from '../../containers/ErrorContext'
import { SideBarStateContext } from '../../containers/SideBarState'

export function useHandleNetworkError() {
  const changeErrorContext = useLoadedContext(SideBarErrorContext).onChange
  const changeStateContext = useLoadedContext(SideBarStateContext).onChange

  return useCallback(
    function handleNetworkError(err: Error) {
      const message = platform.mapErrorMessage?.(err) || err.message
      if (message === errors.EMPTY_PROJECT) {
        changeErrorContext('This project seems to be empty.')
        return
      }

      if (message === errors.BLOCKED_PROJECT) {
        changeErrorContext('Access to the project is blocked.')
        return
      }

      switch (message) {
        case errors.TOKEN_ORIGIN_MISMATCH: return changeStateContext({ accessIssue: 'token-origin' })
        case errors.BAD_CREDENTIALS: return changeStateContext({ accessIssue: 'credentials' })
        case errors.NOT_FOUND: return changeStateContext({ accessIssue: 'not-found' })
        case errors.FORBIDDEN: return changeStateContext({ accessIssue: 'forbidden' })
        case errors.API_RATE_LIMIT: return changeStateContext({ accessIssue: 'rate-limit' })
        case errors.INVALID_RESPONSE: return changeStateContext({ accessIssue: 'response' })
        case errors.CONNECTION_BLOCKED: return changeStateContext({ accessIssue: 'connection' })
      }

      if (message === errors.SERVER_FAULT) {
        changeErrorContext(`${platformName} server went down.`)
        return
      }

      changeStateContext('disabled')
      changeErrorContext('Something unexpected happened.')
      throw err
    },
    [changeErrorContext, changeStateContext],
  )
}

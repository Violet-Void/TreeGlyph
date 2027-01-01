import { PropsWithChildren } from 'common'
import React, { useMemo } from 'react'
import { useLoadedContext } from 'utils/hooks/useLoadedContext'
import { useStateIO } from 'utils/hooks/useStateIO'
import { SideBarErrorContext } from './ErrorContext'
import { useInspector } from './Inspector'

export type SideBarState =
  | 'disabled'
  | 'getting-access-token'
  | 'after-getting-access-token' // mid-state for a smoother state switch out of 'getting-access-token'
  | 'meta-loading'
  | 'meta-loaded'
  | 'tree-loading'
  | 'tree-rendering'
  | 'tree-rendered'
  | 'idle'
  | 'error' // when error occurs, sidebar should never expand
  | 'error-due-to-auth' // this is a special error, user can expand sidebar and set token to fix the error

// A recoverable failure never sets the fatal error context. Keep that category
// stable for the sidebar's layout/navigation, with a specific reason for its UI.
export type AccessIssue = 'credentials' | 'token-origin' | 'not-found' | 'forbidden' | 'rate-limit' | 'connection' | 'response'
type StateUpdate = SideBarState | { accessIssue: AccessIssue }
export type SideBarStateContextShape = IO<SideBarState, StateUpdate> & { accessIssue?: AccessIssue }

export const SideBarStateContext = React.createContext<SideBarStateContextShape | null>(null)

export function StateBarStateContextWrapper({ children }: PropsWithChildren) {
  const $state = useStateIO<StateUpdate>('disabled')
  useInspector('SideBarStateContext', $state.value)
  const error = useLoadedContext(SideBarErrorContext).value
  const $$state = useMemo<SideBarStateContextShape>(() => ({
    value: error ? 'error' : typeof $state.value === 'object' ? 'error-due-to-auth' : $state.value,
    accessIssue: typeof $state.value === 'object' ? $state.value.accessIssue : undefined,
    onChange: $state.onChange,
  }), [$state, error])

  return <SideBarStateContext.Provider value={$$state}>{children}</SideBarStateContext.Provider>
}

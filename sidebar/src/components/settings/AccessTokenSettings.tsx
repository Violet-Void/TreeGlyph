import { beginOAuth, oauthConfigured } from 'utils/oauthFlow'
import { Box, Button, Spinner, Text, TextInput } from '@primer/react'
import { useConfigs } from 'containers/ConfigsContext'
import { SideBarStateContext } from 'containers/SideBarState'
import { platform } from 'platforms'
import { Gitea } from 'platforms/Gitea'
import { Gitee } from 'platforms/Gitee'
import React, { useCallback, useEffect, useState } from 'react'
import { IIFC } from 'react-iifc'
import { useLoadedContext } from 'utils/hooks/useLoadedContext'
import { useStateIO } from 'utils/hooks/useStateIO'

const ACCESS_TOKEN_REGEXP = /^([0-9a-fA-F]+|gh[pousr]_[A-Za-z0-9_]+)$/

export function AccessTokenSettings() {
  const configContext = useConfigs()
  const { accessToken } = configContext.value
  const hasAccessToken = Boolean(accessToken)
  const [accessTokenInputValue, setAccessTokenInputValue] = useState('')
  const useAccessTokenHint = useStateIO<React.ReactNode>('')
  const focusInput = useStateIO(false)
  const sidebarState = useLoadedContext(SideBarStateContext).value

  const { value: accessTokenHint } = useAccessTokenHint

  useEffect(() => {
    // clear input when access token updates
    setAccessTokenInputValue('')
  }, [accessToken])

  const saveToken = useCallback(
    async (
      hint: typeof useAccessTokenHint.value = (
        <span>
          <a href="#" onClick={() => window.location.reload()}>
            Reload
          </a>{' '}
          to activate!
        </span>
      ),
    ) => {
      if (accessTokenInputValue) {
        configContext.onChange({ accessToken: accessTokenInputValue })
        setAccessTokenInputValue('')
        useAccessTokenHint.onChange(hint)
      }
    },
    [accessTokenInputValue], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return (
    <div className="settings-token">
      <Text as="p">
        Use only a token issued by <strong>{location.host}</strong> for this repository. Never paste
        a token from another host.{' '}
        {location.origin === 'https://github.com' && (
          <a
            href="https://docs.github.com/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens"
            target="_blank"
            rel="noopener noreferrer"
          >
            Token help ↗
          </a>
        )}
      </Text>
      {sidebarState === 'getting-access-token' ? (
        <Box display="inline-flex" alignItems="center" sx={{ gap: 2 }}>
          <Spinner size="small" />
          <Text>Getting access token</Text>
        </Box>
      ) : hasAccessToken ? (
        <IIFC>
          {() => {
            const [showConfirmButton, setShowConfirmButton] = useState(false)
            return (
              <Box>
                {showConfirmButton ? (
                  <IIFC>
                    {() => {
                      const [allowClear, setAllowClear] = useState(false)
                      const waitForSeconds = 3
                      const timePast = useTimePast(1000, waitForSeconds * 1000)
                      useEffect(() => {
                        const timeout = setTimeout(() => setAllowClear(true), waitForSeconds * 1000)
                        return () => clearTimeout(timeout)
                      }, [])
                      const countDown = waitForSeconds - timePast

                      return (
                        <Box>
                          <Text as="p">Are you sure to clear the token?</Text>
                          <Box display="inline-flex" sx={{ gap: 2 }}>
                            <Button
                              variant="danger"
                              disabled={!allowClear}
                              onClick={() => configContext.onChange({ accessToken: '' })}
                            >
                              {countDown ? `Confirm (${countDown}s)` : `Confirm`}
                            </Button>
                            <Button onClick={() => setShowConfirmButton(false)}>Cancel</Button>
                          </Box>
                        </Box>
                      )
                    }}
                  </IIFC>
                ) : (
                  <Box>
                    <Text as="p">Your token has been saved.</Text>
                    <Button onClick={() => setShowConfirmButton(true)}>Clear</Button>
                  </Box>
                )}
              </Box>
            )
          }}
        </IIFC>
      ) : (
        <div>
          {platform === Gitea ? (
            // TODO
            <Text>Note: OAuth for Gitea is unavailable</Text>
          ) : platform === Gitee ? (
            // disabled for Gitee as it does not support dynamic redirect_uri
            <Text>Note: OAuth for Gitee is unavailable</Text>
          ) : !oauthConfigured() ? (
            <Text>Use a personal access token for this local build.</Text>
          ) : (
            <button
              type="button"
              className="settings-link"
              onClick={() => {
                if (platform.isEnterprise()) {
                  alert(`OAuth for enterprise is not available.`)
                  return
                }
                // use js here to make sure redirect_uri is latest url
                void beginOAuth(platform.getOAuthLink())
              }}
            >
              Create with OAuth (recommended)
            </button>
          )}
          <div className={'access-token-input-control'}>
            <TextInput
              sx={{ marginRight: 1 }}
              className={'access-token-input'}
              value={accessTokenInputValue}
              type="password"
              autoComplete="off"
              aria-label={`Access token for ${location.host}`}
              placeholder="Enter token"
              onFocus={() => focusInput.onChange(true)}
              onBlur={() => focusInput.onChange(false)}
              onChange={({ currentTarget: { value } }) => {
                setAccessTokenInputValue(value)
                useAccessTokenHint.onChange(
                  ACCESS_TOKEN_REGEXP.test(value) ? '' : 'TreeGlyph does not recognize the token.',
                )
              }}
              onKeyPress={({ key }) => {
                if (key === 'Enter') saveToken()
              }}
            />
            <Button onClick={() => saveToken()} disabled={!accessTokenInputValue}>
              Save
            </Button>
          </div>
        </div>
      )}
      {accessTokenHint && <span className={'hint'}>{accessTokenHint}</span>}
    </div>
  )
}

function useTimePast(unit = 1000, max?: number) {
  const [timePast, setTimePast] = useState(0)
  useEffect(() => {
    const checkInterval = (unit / 10) >> 0 // 10x check times for better accuracy
    const start = Date.now()
    let memoLastValue = 0
    const interval = setInterval(() => {
      const now = Date.now()
      const pastInMilliseconds = now - start
      const pastInSeconds = (pastInMilliseconds / 1000) >> 0
      if (pastInSeconds !== memoLastValue) {
        setTimePast(pastInSeconds)
        memoLastValue = pastInSeconds

        if (max && pastInMilliseconds >= max) clearInterval(interval)
      }
    }, checkInterval)

    return () => clearInterval(interval)
  }, [unit, max])

  return timePast
}

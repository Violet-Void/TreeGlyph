import { beginOAuth, oauthConfigured } from 'utils/oauthFlow'
import { Box, Button, Spinner, Text, TextInput } from '@primer/react'
import { useConfigs } from 'containers/ConfigsContext'
import { SideBarStateContext } from 'containers/SideBarState'
import { platform } from 'platforms'
import { Gitea } from 'platforms/Gitea'
import { Gitee } from 'platforms/Gitee'
import React, { useEffect, useState } from 'react'
import { IIFC } from 'react-iifc'
import { useLoadedContext } from 'utils/hooks/useLoadedContext'
import { isHeaderSafeToken } from 'platforms/accessToken'
import { SettingsSection } from './SettingsSection'

export function AccessTokenSettings() {
  const configContext = useConfigs()
  const { accessToken } = configContext.value
  const hasAccessToken = Boolean(accessToken)
  const [accessTokenInputValue, setAccessTokenInputValue] = useState('')
  const [replacing, setReplacing] = useState(false)
  const invalid = accessTokenInputValue.length > 0 && !isHeaderSafeToken(accessTokenInputValue)
  const validationId = React.useId()
  const sidebarState = useLoadedContext(SideBarStateContext).value

  useEffect(() => {
    setAccessTokenInputValue('')
    setReplacing(false)
  }, [accessToken])

  const saveToken = () => {
    if (!isHeaderSafeToken(accessTokenInputValue)) return
    configContext.onChange({ accessToken: accessTokenInputValue })
    setAccessTokenInputValue('')
    setReplacing(false)
  }

  return (
    <SettingsSection
      title={
        <>
          Access Token{' '}
          {location.origin === 'https://github.com' && (
            <a
              href="https://docs.github.com/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens"
              title="A token is required to access private repositories or bypass API rate limits"
              target="_blank"
              rel="noopener noreferrer"
            >
              (?)
            </a>
          )}
        </>
      }
    >
      <Text as="p">
        Use only a token issued by <strong>{location.host}</strong> for this repository. Never paste
        a token from another host.
      </Text>
      {sidebarState === 'getting-access-token' ? (
        <Box display="inline-flex" alignItems="center" sx={{ gap: 2 }}>
          <Spinner size="small" />
          <Text>Getting access token</Text>
        </Box>
      ) : hasAccessToken && !replacing ? (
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
                    <Button onClick={() => setReplacing(true)}>Replace token</Button>{' '}
                    <Button onClick={() => setShowConfirmButton(true)}>Clear</Button>
                  </Box>
                )}
              </Box>
            )
          }}
        </IIFC>
      ) : (
        <div>
          {replacing ? (
            <Text as="p">Enter a replacement. Your saved token is kept until you save.</Text>
          ) : platform === Gitea ? (
            // TODO
            <Text>Note: OAuth for Gitea is unavailable</Text>
          ) : platform === Gitee ? (
            // disabled for Gitee as it does not support dynamic redirect_uri
            <Text>Note: OAuth for Gitee is unavailable</Text>
          ) : !oauthConfigured() ? (
            <Text>Use a personal access token for this local build.</Text>
          ) : (
            <a
              className={'link-button'}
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
            </a>
          )}
          <div className={'access-token-input-control'}>
            <TextInput
              sx={{ marginRight: 1 }}
              className={'access-token-input'}
              value={accessTokenInputValue}
              placeholder="Or input here manually"
              type="password"
              autoComplete="off"
              aria-label={`Access token for ${location.host}`}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? validationId : undefined}
              onChange={({ currentTarget: { value } }) => setAccessTokenInputValue(value)}
              onKeyPress={({ key }) => {
                if (key === 'Enter') saveToken()
              }}
            />
            <Button onClick={() => saveToken()} disabled={!accessTokenInputValue || invalid}>
              Save
            </Button>
          </div>
          {invalid && <p id={validationId} role="alert">This token contains spaces or unsupported characters. Paste the token alone.</p>}
          {replacing && <Button onClick={() => { setReplacing(false); setAccessTokenInputValue('') }}>Cancel replacement</Button>}
        </div>
      )}
    </SettingsSection>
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

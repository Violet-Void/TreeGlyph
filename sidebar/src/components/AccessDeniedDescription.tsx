import { Button } from '@primer/react'
import { useConfigs } from 'containers/ConfigsContext'
import { ReloadContext } from 'containers/ReloadContext'
import { SideBarStateContext } from 'containers/SideBarState'
import { GITHUB_OAUTH } from 'env'
import { platform, platformName } from 'platforms'
import { GitHub } from 'platforms/GitHub'
import React, { useContext, useState } from 'react'
import { useLoadedContext } from 'utils/hooks/useLoadedContext'
import { AccessTokenSettings } from './settings/AccessTokenSettings'
import { SettingsSection } from './settings/SettingsSection'

export function AccessDeniedDescription() {
  const { accessToken } = useConfigs().value
  const { accessIssue } = useLoadedContext(SideBarStateContext)
  const retry = useContext(ReloadContext)
  const [edit, setEdit] = useState(false)
  const [heading, detail] = (() => {
    switch (accessIssue) {
      case 'token-origin':
        return ['Token not sent', 'The API is on a different origin from this site. Clear the saved token to try without it.']
      case 'credentials':
        return accessToken
          ? ['Access token rejected', `The token saved for ${location.host} is invalid or expired. Replace or clear it, then try again.`]
          : ['Access Denied', 'Authentication is required to load this tree.']
      case 'response':
        return [`${platformName} returned an unreadable response.`, 'Try again. This does not mean your token is invalid.']
      case 'connection':
        return [`Cannot connect to ${platformName}.`, 'Check your connection and retry. This does not mean your token is invalid.']
      case 'rate-limit':
        return ['Access Denied', 'API rate limit reached. Wait before retrying.']
      case 'forbidden':
        return ['Access Denied', 'Repository access denied. Check your account permissions for this repository.']
      default:
        return ['Access Denied', 'Repository or ref not found. Check the URL and your access to private repositories.']
    }
  })()
  return (
    <div className="description-area">
      <h2>{heading}</h2>
      <p>{detail}</p>
      {accessToken && (accessIssue === 'forbidden' || accessIssue === 'not-found') &&
        platform === GitHub && location.origin === 'https://github.com' && GITHUB_OAUTH.clientId && (
          <p>
            Used OAuth?{' '}
            <a href={`https://github.com/settings/connections/applications/${GITHUB_OAUTH.clientId}`}>
              Review your GitHub grant
            </a>.
          </p>
        )}
      <Button onClick={retry}>Retry loading tree</Button>{' '}
      <Button aria-expanded={edit} onClick={() => setEdit(open => !open)}>Manage access token</Button>
      {edit && (
        <SettingsSection title="Access Token">
          <AccessTokenSettings />
        </SettingsSection>
      )}
    </div>
  )
}

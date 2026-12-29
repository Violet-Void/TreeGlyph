import { useConfigs } from 'containers/ConfigsContext'
import { GITHUB_OAUTH } from 'env'
import { platform } from 'platforms'
import { GitHub } from 'platforms/GitHub'
import React from 'react'

export function AccessDeniedDescription() {
  const { accessToken } = useConfigs().value
  const hasToken = Boolean(accessToken)

  return (
    <div className={'description-area'}>
      <h2>Access Denied</h2>
      {hasToken ? (
        <>
          <p>
            Current access token is either invalid or not granted with permissions to access this
            project.
          </p>
          {platform === GitHub &&
            location.origin === 'https://github.com' &&
            GITHUB_OAUTH.clientId && (
              <p>
                You can grant or request access{' '}
                <a
                  href={`https://github.com/settings/connections/applications/${GITHUB_OAUTH.clientId}`}
                >
                  here
                </a>{' '}
                if you setup TreeGlyph with OAuth. Or try clear and set token again.
              </p>
            )}
        </>
      ) : (
        <p>
          TreeGlyph needs access token to read this project. Please setup access token in the
          settings panel below.
        </p>
      )}
    </div>
  )
}

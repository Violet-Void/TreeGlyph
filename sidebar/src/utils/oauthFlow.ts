import { GITHUB_OAUTH } from 'env'
import { treeglyphServiceHost } from './networkService'
const pendingKey = 'treeglyph:pendingGitHubOAuth'
type Pending = { state: string; path: string; startedAt: number }
export const oauthConfigured = () =>
  Boolean(GITHUB_OAUTH.clientId && treeglyphServiceHost && location.origin === 'https://github.com')
export async function beginOAuth(address: string) {
  if (!oauthConfigured()) return
  const destination = new URL(address)
  if (
    destination.origin !== 'https://github.com' ||
    destination.pathname !== '/login/oauth/authorize'
  )
    return
  const state = crypto.randomUUID()
  await browser.storage.local.set({
    [pendingKey]: { state, path: location.pathname, startedAt: Date.now() },
  })
  destination.searchParams.set('state', state)
  location.assign(destination.href)
}
export async function consumeOAuth(code: string | null, state: string | null) {
  if (!oauthConfigured() || !code || !state) return false
  const pending = (await browser.storage.local.get(pendingKey))[pendingKey] as Pending | undefined
  if (
    !pending ||
    pending.path !== location.pathname ||
    pending.state !== state ||
    Date.now() - pending.startedAt > 10 * 60 * 1000
  )
    return false
  await browser.storage.local.remove(pendingKey)
  return true
}

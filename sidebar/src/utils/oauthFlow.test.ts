/**
 * @jest-environment jsdom
 * @jest-environment-options {"url":"https://github.com/acme/demo"}
 */
import { consumeOAuth } from './oauthFlow'
jest.mock('env', () => ({ GITHUB_OAUTH: { clientId: 'local-test-app' } }))
jest.mock('./networkService', () => ({ treeglyphServiceHost: 'exchange.example.invalid' }))

const pending = 'treeglyph:pendingGitHubOAuth'
const local = { get: jest.fn(), remove: jest.fn() }
beforeEach(() => {
  jest.clearAllMocks()
  Object.defineProperty(globalThis, 'browser', {
    value: { storage: { local } },
    configurable: true,
  })
})
afterEach(() => {
  Reflect.deleteProperty(globalThis, 'browser')
})

it('ignores a callback with no locally initiated flow', async () => {
  local.get.mockResolvedValue({})
  expect(await consumeOAuth('synthetic-code', 'synthetic-state')).toBe(false)
  expect(local.remove).not.toHaveBeenCalled()
})
it('only consumes the matching, unexpired state for this path', async () => {
  for (const entry of [
    { state: 'other', path: '/acme/demo', startedAt: Date.now() },
    { state: 'state', path: '/another/repo', startedAt: Date.now() },
    { state: 'state', path: '/acme/demo', startedAt: 0 },
  ]) {
    local.get.mockResolvedValue({ [pending]: entry })
    expect(await consumeOAuth('code', 'state')).toBe(false)
  }
  expect(local.remove).not.toHaveBeenCalled()
  local.get.mockResolvedValue({
    [pending]: { state: 'state', path: '/acme/demo', startedAt: Date.now() },
  })
  expect(await consumeOAuth('code', 'state')).toBe(true)
  expect(local.remove).toHaveBeenCalledWith(pending)
})

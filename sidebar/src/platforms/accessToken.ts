import { errors } from './errors'

// PAT formats differ between hosts and can change. Check only transport safety,
// not a vendor prefix or length: reject whitespace, controls and non-ByteString
// values before they can be persisted or used in an Authorization header.
export function isHeaderSafeToken(token: string): boolean {
  return typeof token === 'string' && token.length > 0 && !/[^\x21-\x7e\xa1-\xff]/.test(token)
}

export async function fetchWithAccessToken(url: string, token?: string): Promise<Response> {
  if (token && !isHeaderSafeToken(token)) throw new Error(errors.BAD_CREDENTIALS)
  let response: Response
  try {
    response = await fetch(url, { headers: token ? { Authorization: `token ${token}` } : {} })
  } catch {
    throw new Error(errors.CONNECTION_BLOCKED)
  }

  if (response.status === 401) throw new Error(errors.BAD_CREDENTIALS)
  if (response.status === 404) throw new Error(errors.NOT_FOUND)
  if (response.status === 429) throw new Error(errors.API_RATE_LIMIT)
  if (response.status === 403) {
    if (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after')) {
      throw new Error(errors.API_RATE_LIMIT)
    }
    const body = await response.json().catch(() => null)
    if (typeof body?.message === 'string' && /\brate limit/i.test(body.message)) {
      throw new Error(errors.API_RATE_LIMIT)
    }
    throw new Error(errors.FORBIDDEN)
  }
  return response
}

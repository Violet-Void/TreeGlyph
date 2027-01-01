import { errors } from './errors'

// Fetch resolves at the headers. An interrupted body is a connection failure;
// a fully received response that cannot be parsed is not a credential error.
export async function readJsonBody(response: Response, { allowStatusOnly = false } = {}) {
  let text: string
  try {
    text = await response.text()
  } catch {
    throw new Error(errors.CONNECTION_BLOCKED)
  }
  try {
    return JSON.parse(text)
  } catch {
    // An HTTP denial can legitimately have no JSON (empty body, proxy HTML
    // or plain text). Do not reinterpret its status as a malformed API reply.
    // A failed stream read was already distinguished above.
    if (allowStatusOnly && (!text.trim() || !hasJsonType(response))) return null
    throw new Error(errors.INVALID_RESPONSE)
  }
}

function hasJsonType(response: Response) {
  const type = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  return type === 'application/json' || !!type?.endsWith('+json')
}

export function readJsonResponse(response: Response) {
  if (!hasJsonType(response)) {
    throw new Error(errors.INVALID_RESPONSE)
  }
  return readJsonBody(response)
}

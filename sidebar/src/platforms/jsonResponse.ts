import { errors } from './errors'

// Fetch resolves at the headers. An interrupted body is a connection failure;
// a fully received response that cannot be parsed is not a credential error.
export async function readJsonBody(response: Response) {
  let text: string
  try {
    text = await response.text()
  } catch {
    throw new Error(errors.CONNECTION_BLOCKED)
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(errors.INVALID_RESPONSE)
  }
}

export function readJsonResponse(response: Response) {
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(errors.INVALID_RESPONSE)
  }
  return readJsonBody(response)
}

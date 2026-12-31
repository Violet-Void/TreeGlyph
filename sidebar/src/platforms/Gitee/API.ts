import { fetchWithAccessToken } from 'platforms/accessToken'
import { raiseError } from 'analytics'
import { errors } from 'platforms/errors'
import { is } from 'utils/is'
import { treeglyphServiceHost } from 'utils/networkService'

function isEmptyProject(content: JSONValue) {
  return is.JSON.object(content) && content?.['message'] === 'Git Repository is empty.'
}

function isBlockedProject(content: JSONValue) {
  return is.JSON.object(content) && content?.['message'] === 'Repository access blocked'
}

async function request(
  url: string,
  {
    accessToken,
  }: {
    accessToken?: string
  } = {},
) {
  // Gitee API URLs point at gitee.com, including on opt-in custom sites.
  // Never send another site's saved token or silently fall back to anonymous.
  if (accessToken && new URL(url).origin !== window.location.origin) {
    throw new Error(errors.TOKEN_ORIGIN_MISMATCH)
  }
  const res = await fetchWithAccessToken(url, accessToken)
  try {
    const contentType = res.headers.get('Content-Type') || res.headers.get('content-type')
    if (!contentType) {
      throw new Error(`Response has no content type`)
    } else if (!contentType.includes('application/json')) {
      throw new Error(`Response content type is ${contentType}`)
    }
    // About res.ok:
    // True if res.status between 200~299
    // Ref: https://developer.mozilla.org/en-US/docs/Web/API/Response/ok
    if (res.ok) {
      return res.json()
    } else {
      if (res.status === 500) throw new Error(errors.SERVER_FAULT)
      else {
        const content = await res.json()
        if (isEmptyProject(content)) throw new Error(errors.EMPTY_PROJECT)
        if (isBlockedProject(content)) throw new Error(errors.BLOCKED_PROJECT)
        // Unknown type of error, report it!
        raiseError(new Error(res.statusText))
        throw new Error(content && content.message)
      }
    }
  } catch {
    throw new Error(errors.CONNECTION_BLOCKED)
  }
}

export async function getRepoMeta(
  userName: string,
  repoName: string,
  accessToken?: string,
): Promise<GiteeAPI.MetaData> {
  const url = `https://gitee.com/api/v5/repos/${encodeURIComponent(userName)}/${encodeURIComponent(
    repoName,
  )}`
  return await request(url, { accessToken })
}

export async function getTreeData(
  userName: string,
  repoName: string,
  branchName: string,
  accessToken?: string,
): Promise<GiteeAPI.TreeData> {
  const url = `https://gitee.com/api/v5/repos/${encodeURIComponent(userName)}/${encodeURIComponent(
    repoName,
  )}/git/trees/${encodeURIComponent(branchName)}?recursive=1`
  return await request(url, { accessToken })
}

export async function getBlobData(
  userName: string,
  repoName: string,
  sha: string,
  accessToken?: string,
): Promise<GiteeAPI.BlobData> {
  const url = `https://gitee.com/api/v5/repos/${encodeURIComponent(userName)}/${encodeURIComponent(
    repoName,
  )}/git/blobs/${encodeURIComponent(sha)}`
  return await request(url, { accessToken })
}

export async function OAuth(code: string): Promise<string | null> {
  const endpoint = `https://${treeglyphServiceHost}/oauth/gitee?${new URLSearchParams({ code })}`
  const res = await fetch(endpoint, {
    method: 'post',
  })

  if (res.ok) {
    const body = await res.json()
    const accessToken = body?.accessToken
    if (typeof accessToken === 'string') return accessToken
  }
  return null
}

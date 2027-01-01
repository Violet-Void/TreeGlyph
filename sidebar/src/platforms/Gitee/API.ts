import { fetchWithAccessToken } from 'platforms/accessToken'
import { errors } from 'platforms/errors'
import { readJsonResponse } from 'platforms/jsonResponse'
import { is } from 'utils/is'
import { treeglyphServiceHost } from 'utils/networkService'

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
  if (res.status >= 500) throw new Error(errors.SERVER_FAULT)
  const content = await readJsonResponse(res)
  if (res.ok) return content

  const message = is.JSON.object(content) ? content.message : undefined
  switch (message) {
    case 'Git Repository is empty.': throw new Error(errors.EMPTY_PROJECT)
    case 'Repository access blocked': throw new Error(errors.BLOCKED_PROJECT)
    case 'Only signed in user is allowed to call APIs.': throw new Error(errors.BAD_CREDENTIALS)
    // Keep an unsupported API response recoverable; don't expose arbitrary
    // response text or misreport a completed HTTP exchange as a connection loss.
    default: throw new Error(errors.INVALID_RESPONSE)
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

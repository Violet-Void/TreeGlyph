import { fetchWithAccessToken } from 'platforms/accessToken'
import { raiseError } from 'analytics'
import { errors } from 'platforms/errors'
import { readJsonResponse } from 'platforms/jsonResponse'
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
  const res = await fetchWithAccessToken(url, accessToken)

  if (res.status === 500) throw new Error(errors.SERVER_FAULT)
  const content = await readJsonResponse(res)
  if (res.ok) return content
  if (isEmptyProject(content)) throw new Error(errors.EMPTY_PROJECT)
  if (isBlockedProject(content)) throw new Error(errors.BLOCKED_PROJECT)
  raiseError(new Error(res.statusText))
  throw new Error(content && content.message)
}

export const API_ENDPOINT = `${window.location.origin}/api/v1`

export async function getRepoMeta(
  userName: string,
  repoName: string,
  accessToken?: string,
): Promise<GiteaAPI.MetaData> {
  const url = `${API_ENDPOINT}/repos/${userName}/${repoName}`
  return await request(url, { accessToken })
}

export async function getTreeData(
  userName: string,
  repoName: string,
  branchName: string,
  recursive?: boolean,
  accessToken?: string,
): Promise<GiteaAPI.TreeData> {
  const search = new URLSearchParams()
  if (recursive) search.set('recursive', '1')
  const url = `${API_ENDPOINT}/repos/${userName}/${repoName}/git/trees/${branchName}?${search}`
  return await request(url, { accessToken })
}

export async function getBlobData(
  userName: string,
  repoName: string,
  sha: string,
  accessToken?: string,
): Promise<GitHubAPI.BlobData> {
  const url = `${API_ENDPOINT}/repos/${userName}/${repoName}/git/blobs/${sha}`
  return await request(url, { accessToken })
}

export async function OAuth(code: string): Promise<string | null> {
  const endpoint = `https://${treeglyphServiceHost}/oauth/gitea?${new URLSearchParams({ code })}`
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

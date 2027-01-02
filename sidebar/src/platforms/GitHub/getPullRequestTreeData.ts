import { map } from 'utils/map'
import { getPageRoute, sanitizedLocation } from 'utils/URLHelper'
import * as API from './API'
import {
  getPRDiffTotalStat,
  getPullRequestFilesCount,
  resolveEmbeddedPullRequestData,
} from './DOMHelper'
import { isInPullFilesPage } from './URLHelper'
import { DiffSummary } from './embeddedDataStructures'
import { processTree } from './index'
import { getCommentsMap, normalizeGitHubPath } from './utils'

function getFastFileCount() {
  const FAST_GET_DIFF_THRESHOLD = 10000
  const FAST_GET_FILES_THRESHOLD = 200
  const { added, removed } = getPRDiffTotalStat()
  const count = getPullRequestFilesCount()
  if (added === null || removed === null || count === null) return null
  return added + removed >= FAST_GET_DIFF_THRESHOLD || count >= FAST_GET_FILES_THRESHOLD ? count : null
}

export async function getPullRequestTreeData(
  metaData: MetaData,
  pullId: string,
  accessToken?: string,
  signal?: AbortSignal,
) {
  const { userName, repoName, pullRequest } = metaData
  const url = new URL(pullRequest ? location.origin + pullRequest.route : sanitizedLocation.href)
  const canReuseDocument = () => !pullRequest?.provisional &&
    url.pathname + url.search === getPageRoute()
  // Only a settled, matching page can supply the fast-pagination count.
  // Otherwise follow the target API's Link headers, never the outgoing DOM.
  const count = canReuseDocument() ? getFastFileCount() : null
  const [treeData, commentData] = await Promise.all([
    count === null
      ? safeGetPullRequestTreeData(metaData, pullId, accessToken, signal)
      : fastGetPullRequestTreeData(metaData, pullId, count, accessToken, signal),
    API.getPullComments(userName, repoName, pullId, accessToken),
  ])

  signal?.throwIfAborted()
  const [fileChangesPagePath, docs] = await API.getPullPageDocuments(
    userName, repoName, pullId,
    isInPullFilesPage(url.pathname)
      ? { url: url.href, document: canReuseDocument() ? document : undefined } : undefined,
  )

  const diffSummaryMap = resolveDiffSummaryMap(docs)

  // The embedded `diffSummaries` JSON only ships with the "New Files
  // Changed Experience". On the classic experience (feature preview off)
  // it's absent, so the per-file viewed state lives in the rendered diff
  // DOM instead. Recover it from there when the embedded data is missing.
  const classicReviewedMap = diffSummaryMap.size > 0 ? null : resolveClassicReviewedMap(docs)

  const fileHashMap =
    diffSummaryMap.size > 0
      ? new Map(map(diffSummaryMap, ([, { path, pathDigest }]) => [path, `diff-${pathDigest}`]))
      : resolveFileHashMap(docs)

  url.pathname = fileChangesPagePath
  const commentsMap = getCommentsMap(commentData)
  const nodes: TreeNode[] = treeData.map(
    ({
      filename,
      sha,
      additions,
      deletions,
      changes,
      status,
      raw_url: rawLink,
      blob_url: permalink,
    }) => {
      url.hash = fileHashMap.get(filename) || ''
      return {
        path: filename || '',
        type: 'blob',
        name: filename?.split('/').pop() || '',
        url: `${url}`,
        permalink,
        rawLink,
        sha,
        reviewed: diffSummaryMap.get(filename)?.markedAsViewed ?? classicReviewedMap?.get(filename),
        comments: commentsMap.get(filename),
        diff: {
          status,
          additions,
          deletions,
          changes,
        },
      }
    },
  )

  const root = processTree(nodes)
  return { root }
}

const GITHUB_API_RESPONSE_LENGTH_LIMIT = 3000
const GITHUB_API_RESPONSE_MAX_SIZE_PER_PAGE = 100
const MAX_PAGE = Math.ceil(GITHUB_API_RESPONSE_LENGTH_LIMIT / GITHUB_API_RESPONSE_MAX_SIZE_PER_PAGE)

function resolveFileHashMap(docs: Document[]) {
  // query all elements at once to make getFileElementHash run faster
  const elementsHavePath = docs.map(doc => doc.querySelectorAll(`[data-path]`))
  const fileHashMap = new Map<string, string>()
  for (const group of elementsHavePath) {
    for (let i = 0; i < group.length; i++) {
      const element = group[i]
      const id = element.parentElement?.id
      if (id) {
        const path = element.getAttribute('data-path')
        if (path) fileHashMap.set(path, id)
      }
    }
  }

  return fileHashMap
}

// Classic ("New Files Changed Experience" off) viewed-state reader. Each
// file's diff block (`#diff-<digest>`) contains a `[data-path]` element and
// a per-file `input[name="viewed"]` reflecting the signed-in user's viewed
// state. Returns path -> viewed.
function resolveClassicReviewedMap(docs: Document[]) {
  const reviewedMap = new Map<string, boolean>()
  for (const doc of docs) {
    const pathElements = doc.querySelectorAll('[data-path]')
    for (let i = 0; i < pathElements.length; i++) {
      const rawPath = pathElements[i].getAttribute('data-path')
      if (!rawPath) continue
      const path = normalizeGitHubPath(rawPath)
      const block = pathElements[i].closest('[id^="diff-"]')
      const checkbox = block?.querySelector('input[name="viewed"]')
      if (checkbox instanceof HTMLInputElement) {
        // Read the live `checked` PROPERTY, not the attribute: a click flips
        // the property at once, while GitHub only syncs the server-rendered
        // attribute after its persistence POST resolves. When this runs on
        // the live /files document, the attribute can be 1-2s stale (forever,
        // if the POST failed) and would seed a just-toggled file wrongly.
        reviewedMap.set(path, checkbox.checked)
      }
    }
  }
  return reviewedMap
}

function resolveDiffSummaryMap(docs: Document[]) {
  return docs
    .map(resolveEmbeddedPullRequestData)
    .map(json => {
      const payload = json?.payload
      if (!payload) return null
      if ('pullRequestsFilesRoute' in payload) {
        return payload.pullRequestsFilesRoute
      } else if ('pullRequestsChangesRoute' in payload) {
        return payload.pullRequestsChangesRoute
      }
    })
    .map(pullRequests => pullRequests?.diffSummaries)
    .reduce((map, curr) => {
      curr?.forEach(record => {
        map.set(record.path, record)
      })
      return map
    }, new Map<DiffSummary['path'], DiffSummary>())
}

async function safeGetPullRequestTreeData(
  { userName, repoName }: Pick<MetaData, 'userName' | 'repoName' | 'branchName'>,
  pullId: string,
  accessToken?: string,
  signal?: AbortSignal,
) {
  return (
    await API.getPaginatedData<GitHubAPI.PullTreeData>(
      page => API.requestPullTreeData(
        userName,
        repoName,
        pullId,
        page,
        GITHUB_API_RESPONSE_MAX_SIZE_PER_PAGE,
        accessToken,
      ),
      signal,
    )
  ).flat()
}

async function fastGetPullRequestTreeData(
  { userName, repoName }: Pick<MetaData, 'userName' | 'repoName' | 'branchName'>,
  pullId: string,
  count: number,
  accessToken?: string,
  signal?: AbortSignal,
) {
  const treeData = await API.getPullTreeData(
    userName,
    repoName,
    pullId,
    1,
    GITHUB_API_RESPONSE_MAX_SIZE_PER_PAGE,
    accessToken,
  )

  signal?.throwIfAborted()
  if (treeData.length < count) {
    let page = 1
    const restPages = []
    while (page * GITHUB_API_RESPONSE_MAX_SIZE_PER_PAGE < count) {
      restPages.push(++page)
    }
    if (page > MAX_PAGE) {
      // TODO: hint
    }
    const moreFiles = await Promise.all(
      restPages.map(page =>
        API.getPullTreeData(
          userName,
          repoName,
          pullId,
          page,
          GITHUB_API_RESPONSE_MAX_SIZE_PER_PAGE,
          accessToken,
        ),
      ),
    )
    treeData.push(...moreFiles.flat())
  }

  return treeData
}

import { VisibleNodesGenerator } from 'utils/VisibleNodesGenerator'

// Only a laid-out, non-overlapping native pane is a dock target. Other PR
// routes keep review/metadata full width and expose the preferred-side drawer.
export type NativeColumnMode = 'ordinary' | 'code' | 'review' | 'review-drawer'

// A URL-only visit can reuse repository evidence only while observations
// have stayed in the same known repository body.
export type ProvisionalVisit = { knownRepository?: string }

export type Platform = {
  shouldActivate?(): boolean
  isEnterprise(): boolean
  // branch name might not be available when resolving from DOM and URL
  resolvePartialMetaData(provisional?: ProvisionalVisit): PartialMetaData | null
  // resolveMetaData(metaData: PartialMetaData, accessToken?: string): Async<MetaData>
  getDefaultBranchName(
    metaData: Pick<MetaData, 'userName' | 'repoName'>,
    accessToken?: string,
  ): Promise<string>
  resolveUrlFromMetaData(metaData: MetaData): {
    userUrl: string
    repoUrl: string
    branchUrl: string
  }
  getTreeData(
    metaData: MetaData,
    path?: string,
    recursive?: boolean,
    accessToken?: string,
    signal?: AbortSignal,
  ): Promise<{ root: TreeNode; defer?: boolean }>
  shouldExpandSideBar(deferToNativeFileTree?: boolean | null): boolean
  // True when the sidebar stays collapsed specifically because the host site
  // is showing its own native file tree on a code/PR page (not merely because
  // the page is irrelevant). Drives the one-time auto-collapse hint. The
  // `deferToNativeFileTree` flag mirrors the user setting that disables this
  // deferral (when false, TreeGlyph does not collapse for the native tree).
  isSideBarCollapsedByNativeFileTree?(deferToNativeFileTree?: boolean | null): boolean
  markNativeCodeTreeParts?(): () => void
  watchNativeColumn?(panel: HTMLElement, onMode: (mode: NativeColumnMode) => void): () => void
  focusNativeReviewNavigation?(): void
  shouldExpandAll?(): boolean
  getCurrentPath(branchName: string): string[] | null
  setOAuth(code: string): Promise<string | null>
  getOAuthLink(): string
  delegateFastRedirectAnchorProps?(options?: { node?: TreeNode }):
    | (React.DOMAttributes<HTMLElement> & Record<string, unknown>) // support data-* attributes
    | void
  loadWithFastRedirect?(url: string, element: HTMLElement): boolean | void
  usePlatformHooks?(): void
  usePlatformFileTreeHooks?(fileTree: {
    visibleNodesGenerator?: VisibleNodesGenerator | null
  }): void
  mapErrorMessage?: (error: Error) => string | void
}

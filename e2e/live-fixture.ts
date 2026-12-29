// Optional live tests must opt into a repository the operator chooses. The
// deterministic default acceptance suite never reads this value or goes online.
export const liveFixture = {
  get slug(): string {
    const slug = process.env.TREEGLYPH_LIVE_FIXTURE_REPO || '';
    if (
      !/^[\w.-]+\/[\w.-]+$/.test(slug) ||
      slug.split('/').some((s) => s === '.' || s === '..')
    )
      throw Error(
        'Set TREEGLYPH_LIVE_FIXTURE_REPO=owner/repo to a disposable repository matching the optional live suite.'
      );
    return slug;
  },
};

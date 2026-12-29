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
  get commit(): string {
    const sha = process.env.TREEGLYPH_LIVE_FIXTURE_COMMIT || '';
    if (!/^[0-9a-f]{40}$/i.test(sha))
      throw Error(
        'Set TREEGLYPH_LIVE_FIXTURE_COMMIT to a full commit SHA from the selected fixture repository.'
      );
    return sha.toLowerCase();
  },
  get commitSubject(): string {
    const subject = process.env.TREEGLYPH_LIVE_FIXTURE_COMMIT_SUBJECT || '';
    if (!subject.trim() || /[\r\n]/.test(subject))
      throw Error(
        'Set TREEGLYPH_LIVE_FIXTURE_COMMIT_SUBJECT to the selected commit’s actual one-line subject.'
      );
    return subject.trim();
  },
};

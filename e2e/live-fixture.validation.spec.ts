import { expect, test } from '@playwright/test';
import { liveFixture } from './live-fixture';

test('the commit probe uses a full SHA and the actual subject from the selected repository', () => {
  const keys = [
    'TREEGLYPH_LIVE_FIXTURE_REPO',
    'TREEGLYPH_LIVE_FIXTURE_COMMIT',
    'TREEGLYPH_LIVE_FIXTURE_COMMIT_SUBJECT',
  ] as const;
  const previous = keys.map((k) => process.env[k]);
  try {
    process.env[keys[0]] = 'example/standalone';
    process.env[keys[1]] = 'AB'.repeat(20);
    process.env[keys[2]] = 'Any subject is fine';
    expect(
      `https://github.com/${liveFixture.slug}/commit/${liveFixture.commit}`
    ).toBe('https://github.com/example/standalone/commit/' + 'ab'.repeat(20));
    expect(liveFixture.commitSubject).toBe('Any subject is fine');
    process.env[keys[1]] = 'short-or-invalid';
    expect(() => liveFixture.commit).toThrow(/full commit SHA/);
    delete process.env[keys[1]];
    expect(() => liveFixture.commit).toThrow(/full commit SHA/);
    process.env[keys[2]] = '';
    expect(() => liveFixture.commitSubject).toThrow(/one-line subject/);
  } finally {
    keys.forEach((key, i) => {
      if (previous[i] === undefined) delete process.env[key];
      else process.env[key] = previous[i];
    });
  }
});

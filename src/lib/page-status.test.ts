import { beforeEach, describe, expect, it } from 'vitest';
import { setExtensionProvider, setExtensionStatus } from './page-status';

describe('page-status', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute(
      'data-treeglyph-icons-status'
    );
    document.documentElement.removeAttribute(
      'data-treeglyph-icons-provider'
    );
  });

  it('sets and clears the extension status attribute', () => {
    setExtensionStatus('loading');

    expect(
      document.documentElement.getAttribute(
        'data-treeglyph-icons-status'
      )
    ).toBe('loading');

    setExtensionStatus(null);

    expect(
      document.documentElement.hasAttribute(
        'data-treeglyph-icons-status'
      )
    ).toBe(false);
  });

  it('sets and clears the extension provider attribute', () => {
    setExtensionProvider('forgejo');

    expect(
      document.documentElement.getAttribute(
        'data-treeglyph-icons-provider'
      )
    ).toBe('forgejo');

    setExtensionProvider(null);

    expect(
      document.documentElement.hasAttribute(
        'data-treeglyph-icons-provider'
      )
    ).toBe(false);
  });
});

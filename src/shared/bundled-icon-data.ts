// Some host pages don't allow Safari extension URLs as image sources. The
// background worker only serves names in TreeGlyph's bundled SVG allowlist.
export function createBundledIconDataReader(
  send: (message: {
    cmd: 'getIconDataUrl';
    iconName: string;
  }) => Promise<unknown>
) {
  const cache = new Map<string, Promise<string | undefined>>();
  return (iconName: string) => {
    let pending = cache.get(iconName);
    if (!pending) {
      let request: Promise<unknown>;
      try {
        request = send({ cmd: 'getIconDataUrl', iconName });
      } catch {
        return Promise.resolve(undefined);
      }
      pending = request.then(
        (url) => {
          if (typeof url === 'string' && /^data:image\/svg\+xml[;,]/i.test(url))
            return url;
          cache.delete(iconName);
          return undefined;
        },
        () => {
          cache.delete(iconName);
          return undefined;
        }
      );
      cache.set(iconName, pending);
    }
    return pending;
  };
}

// Some repository pages replace their body or strip extension attributes
// during navigation. Watch only the document's direct children and the
// designated attribute on the current body, not the entire page subtree.
export function observeBodyAttribute(attribute: string, restore: () => void) {
  const start = () => {
    let body: HTMLElement | null;
    const bindBody = () => {
      observer.disconnect();
      observer.observe(document.documentElement, { childList: true });
      body = document.body;
      if (body) {
        observer.observe(body, { attributeFilter: [attribute] });
        restore();
      }
    };
    const observer = new MutationObserver((records) => {
      if (body !== document.body) {
        bindBody();
      } else if (
        body &&
        !body.hasAttribute(attribute) &&
        records.some((record) => record.type === 'attributes')
      ) {
        restore();
      }
    });
    bindBody();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}

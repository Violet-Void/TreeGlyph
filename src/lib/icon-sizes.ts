import Browser from 'webextension-polyfill';
import { observeBodyAttribute } from './observe-body-attribute';
import { getConfig } from './user-config';

import type { IconSize } from '../shared/display-settings';
export { iconSizes, type IconSize } from '../shared/display-settings';

const ATTRIBUTE_NAME = 'data-treeglyph-icons-size';

export const initIconSizes = () => {
  let latestUpdate = 0;
  const applySize = (size: IconSize) => {
    if (document.body && document.body.getAttribute(ATTRIBUTE_NAME) !== size) {
      document.body.setAttribute(ATTRIBUTE_NAME, size);
    }
  };

  const setIconSize = () => {
    const update = ++latestUpdate;
    const read = async (mayRetry: boolean) => {
      if (update !== latestUpdate) return;
      let size: IconSize;
      try {
        size = await getConfig('iconSize');
      } catch {
        // Retry one transient storage failure, not every unrelated page
        // mutation. Persistent failures wait for a real body/config change.
        if (mayRetry && update === latestUpdate) {
          window.setTimeout(() => void read(false), 250);
        }
        return;
      }
      if (update === latestUpdate) applySize(size);
    };
    void read(true);
  };

  observeBodyAttribute(ATTRIBUTE_NAME, setIconSize);

  const hostKey = `${window.location.hostname}:iconSize`;
  Browser.storage.onChanged.addListener((changes, area) => {
    // Deletion is a real change too: resolve the surviving host/default
    // value instead of keeping the removed override on the open page.
    if (
      area === 'sync' &&
      (Object.hasOwn(changes, hostKey) ||
        Object.hasOwn(changes, 'default:iconSize'))
    ) {
      setIconSize();
    }
  });
};

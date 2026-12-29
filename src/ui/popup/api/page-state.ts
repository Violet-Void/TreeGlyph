import Browser from 'webextension-polyfill';
import { checkAccess } from './access';
import { isPageSupported } from './helper';

export enum PageState {
  Supported,
  NotSupported,
  AskForAccess,
  HasAccess,
}

export const checkPageState = async (tab: Browser.Tabs.Tab) => {
  if (!tab.url || !/^https?:\/\//.test(tab.url)) {
    return PageState.NotSupported;
  }

  const provider = await isPageSupported(tab.url);
  // Only built-in sites have a statically injected content script. A synced
  // custom mapping identifies the provider but does not confer host access.
  if (provider && !provider.isCustom) return PageState.Supported;
  if ((await checkAccess(tab)) === false) return PageState.AskForAccess;

  // checkAccess has restored registration/injection for this tab.
  return provider ? PageState.Supported : PageState.HasAccess;
};

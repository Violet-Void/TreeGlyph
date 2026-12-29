import Browser from 'webextension-polyfill';
import {
  ensureContentScriptInjectedInTab,
  registerContentScriptForHost,
} from '../lib/content-script-registration';
import { getCustomProviders } from '../lib/custom-providers';
import { getProviderMatchDomains } from '../lib/url-patterns';
import { Provider } from '../models';
import azure from './azure';
import bitbucket from './bitbucket';
import forgejo from './forgejo';
import gitea from './gitea';
import gitee from './gitee';
import github from './github';
import gitlab from './gitlab';
import sourceforge from './sourceforge';
import tangled from './tangled';

export const providers: Record<string, () => Provider> = {
  azure,
  bitbucket,
  forgejo,
  gitea,
  gitee,
  github,
  gitlab,
  sourceforge,
  tangled,
};

// Adapter names and custom hostnames are different namespaces: both may be
// "gitlab", while matching different hosts and using different adapters.
const builtInProviders = Object.values(providers).map((create) => create());

function regExpEscape(value: string) {
  return value.replace(/[-[\]{}()*+!<=:?./\\^$|#\s,]/g, '\\$&');
}

type Handler = (() => Provider) | string;
const customCache = new Map<string, { handler: Handler; provider: Provider }>();

export const addGitProvider = (name: string, handler: Handler) => {
  const cached = customCache.get(name);
  if (cached?.handler === handler) return cached.provider;

  // A mapping may have synced from a version that has a different adapter.
  const create =
    typeof handler === 'string'
      ? Object.hasOwn(providers, handler) && providers[handler]
      : handler;
  if (typeof create !== 'function') {
    customCache.delete(name);
    return;
  }
  const provider = create();
  provider.isCustom = true;
  provider.name = name;
  provider.domains = [
    {
      host: name,
      test: new RegExp(`^${regExpEscape(name)}$`),
    },
  ];

  customCache.set(name, { handler, provider });
  return provider;
};

export const removeGitProvider = (name: string) => {
  customCache.delete(name);
};

export const getSelfHostableProviders = () =>
  builtInProviders.filter((provider) => provider.canSelfHost);

export const getSelfHostableProviderNames = () =>
  getSelfHostableProviders().map((provider) => provider.name);

export const getGitProviders = () =>
  getCustomProviders().then((saved) => {
    // The popup and Options edit storage in different JS contexts. The cache
    // can reuse a factory result, but only the current snapshot defines hosts.
    for (const host of customCache.keys()) {
      if (!Object.hasOwn(saved, host)) removeGitProvider(host);
    }
    const result = [...builtInProviders];
    for (const [host, handler] of Object.entries(saved)) {
      const provider = addGitProvider(host, handler);
      if (provider) result.push(provider);
    }
    return result;
  });

export const restoreRegisteredCustomProviderScripts = async () => {
  const customProviders = await getCustomProviders();
  if (!Browser.scripting?.registerContentScripts) return;

  for (const domain of Object.keys(customProviders)) {
    await registerContentScriptForHost(domain).catch(() => undefined);
  }

  const tabs = await Browser.tabs.query({});
  for (const tab of tabs) {
    if (!tab.url?.startsWith('http')) continue;

    const provider = await getGitProvider(tab.url);
    if (provider?.isCustom && tab.id) {
      await ensureContentScriptInjectedInTab(tab.id).catch(() => undefined);
    }
  }
};

/**
 * Get all selectors and functions specific to the Git provider
 */
export const getGitProvider = (domain: string) => {
  const domains = getProviderMatchDomains(domain);

  return getGitProviders().then((registeredProviders) => {
    for (const domain of domains) {
      for (const provider of registeredProviders) {
        for (const d of provider.domains) {
          if (d.test.test(domain)) {
            return provider;
          }
        }
      }
    }

    return null;
  });
};

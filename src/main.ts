import Browser from 'webextension-polyfill';
import { initIconSizes } from './lib/icon-sizes';
import { getResolvedPageConfig } from './lib/page-config';
import { setExtensionProvider, setExtensionStatus } from './lib/page-status';
import { observePage, replaceAllIcons } from './lib/replace-icons';
import { installSidebarPainter } from './lib/sidebar-painter';
import { addConfigChangeListener } from './lib/user-config';
import { Provider } from './models';
import { getGitProvider } from './providers';

interface Possibilities {
  [key: string]: string;
}

type InitResult = 'active' | 'disabled' | 'unsupported';

let iconSizesStarted = false;

const init = async (): Promise<InitResult> => {
  if (!iconSizesStarted) {
    initIconSizes();
    iconSizesStarted = true;
  }
  setExtensionStatus('loading');
  setExtensionProvider(null);

  try {
    const { href } = window.location;
    const provider = await getGitProvider(href);

    if (!provider) {
      setExtensionStatus('unsupported');
      return 'unsupported';
    }

    setExtensionProvider(provider.name);

    const config = await getResolvedPageConfig();

    if (!config.enabled) {
      setExtensionStatus('disabled');
      return 'disabled';
    }

    observePage(
      provider,
      config.iconPack,
      config.fileBindings,
      config.folderBindings
    );
    addConfigChangeListener('iconPack', () => replaceAllIcons(provider));
    setExtensionStatus('active');
    return 'active';
  } catch (error) {
    setExtensionStatus('error');
    throw error;
  }
};

// Keep at most one lookup running. Recovery can arrive while a lookup still
// holds the old provider snapshot, so remember one request to recheck if that
// lookup did not activate the page. A completed unsupported result isn't final.
let startup: InitResult | 'idle' | 'pending' = 'idle';
let queued: 'ready' | 'explicit' | undefined;
const startInit = (explicit = false) => {
  if (startup === 'active' || (startup === 'disabled' && !explicit)) return;
  if (startup === 'pending') {
    if (explicit) queued = 'explicit';
    else queued ??= 'ready';
    return;
  }
  startup = 'pending';
  const finish = (result: InitResult | 'idle') => {
    startup = result;
    const next = queued;
    queued = undefined;
    if (next) startInit(next === 'explicit');
  };
  void Promise.resolve()
    .then(init)
    .then(finish, (error) => {
      console.error('TreeGlyph icon initialization failed', error);
      finish('idle'); // Keep the receiver so the next recovery can retry.
    });
};

// A native observer may already be active while the independent sidebar
// settings read failed. Readiness and explicit recovery reach both owners.
const mountCheck = Symbol.for('treeglyph:check-sidebar-mount');
function ensurePainters(explicit = false) {
  const gate = (
    globalThis as typeof globalThis & {
      [mountCheck]?: { document: Document; ensure: () => void };
    }
  )[mountCheck];
  if (gate?.document === document) gate.ensure();
  installSidebarPainter(explicit);
  startInit(explicit);
}

type Handlers = {
  init: () => void;
  contentScriptReady: () => true;
  guessProvider: (possibilities: Possibilities) => string | null;
};

const handlers: Handlers = {
  init: () => ensurePainters(true),
  contentScriptReady: () => {
    ensurePainters();
    return true;
  },
  guessProvider: (possibilities: Possibilities): string | null => {
    for (const [name, selector] of Object.entries(possibilities)) {
      if (document.querySelector(selector)) {
        return name;
      }
    }
    return null;
  },
};

const processExtensionCommand = (
  message: { cmd: keyof Handlers; args?: unknown[] },
  _: Browser.Runtime.MessageSender,
  sendResponse: (response?: any) => void
) => {
  if (!handlers[message.cmd]) {
    return sendResponse(null);
  }

  if (message.cmd === 'init') {
    handlers.init();
    return sendResponse(null);
  }

  if (message.cmd === 'contentScriptReady') {
    return sendResponse(handlers.contentScriptReady());
  }

  if (message.cmd === 'guessProvider') {
    const result = handlers[message.cmd](
      (message.args || [])[0] as unknown as Possibilities
    );
    return sendResponse(result);
  }
};

// Independently evaluated bundles have different module locals but share the
// extension's isolated world for this document. Do not trust a page DOM marker.
const bootstrapKey = Symbol.for('treeglyph:content-bootstrap:v1');
const scope = globalThis as typeof globalThis & {
  [bootstrapKey]?: { document: Document; ensure: () => void };
};

function bootstrap() {
  const prior = scope[bootstrapKey];
  if (prior?.document === document) {
    try {
      // Check the receiver with the same polyfill instance that wrapped it.
      prior.ensure();
      return;
    } catch {
      // An extension reload can leave an invalidated context on an open page.
    }
  }

  const listener = processExtensionCommand as Browser.Runtime.OnMessageListener;
  let attached = false;
  const ensure = () => {
    const event = Browser.runtime.onMessage;
    if (!attached || !event.hasListener(listener)) {
      event.addListener(listener);
      attached = true;
    }
    ensurePainters();
  };
  ensure();
  scope[bootstrapKey] = { document, ensure };
}

bootstrap();

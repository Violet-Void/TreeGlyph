import { fireEvent, within } from '@testing-library/dom';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DomainSettings } from './domain-settings';

type Changes = Record<string, { newValue?: unknown }>;
type Listener = (changes: Changes, areaName: string) => void;
const { values, listeners, readDelay, writeDelay, removeAck } = vi.hoisted(
  () => ({
    writeDelay: new Map<string, Promise<void>>(),
    removeAck: new Map<string, Promise<void>>(),
    readDelay: { promise: undefined as Promise<void> | undefined },
    values: {} as Record<string, unknown>,
    listeners: new Set<Listener>(),
  })
);

vi.mock('webextension-polyfill', () => ({
  default: {
    storage: {
      sync: {
        get: async (keys: string[] | Record<string, unknown>) => {
          const defaults = Array.isArray(keys) ? {} : { ...keys };
          for (const key of Array.isArray(keys) ? keys : Object.keys(keys)) {
            if (Object.hasOwn(values, key)) {
              (defaults as Record<string, unknown>)[key] = values[key];
            }
          }
          if (readDelay.promise) await readDelay.promise;
          return defaults;
        },
        set: async (items: Record<string, unknown>) => {
          for (const key of Object.keys(items)) {
            const pending = writeDelay.get(key);
            if (pending) await pending;
          }
          Object.assign(values, items);
          const changes = Object.fromEntries(
            Object.entries(items).map(([key, newValue]) => [key, { newValue }])
          );
          for (const listener of listeners) listener(changes, 'sync');
        },
        remove: async (keys: string | string[]) => {
          for (const key of [keys].flat()) {
            delete values[key];
            for (const listener of listeners) listener({ [key]: {} }, 'sync');
          }
          // Underlying storage changes immediately; only its response is delayed.
          for (const key of [keys].flat())
            if (removeAck.has(key)) await removeAck.get(key);
        },
      },
      onChanged: {
        addListener: (listener: Listener) => listeners.add(listener),
        removeListener: (listener: Listener) => listeners.delete(listener),
      },
    },
  },
}));

let root: Root;
let container: HTMLDivElement;
const domain = 'forge.example';
const render = (name = domain) =>
  act(async () => {
    root.render(
      <DomainSettings
        domain={{
          name,
          isCustom: name !== 'default',
          isDefault: name === 'default',
        }}
      />
    );
  });

const checkbox = () =>
  within(container).getByRole('checkbox', {
    name: 'Enable icons',
  }) as HTMLInputElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  readDelay.promise = undefined;
  writeDelay.clear();
  removeAck.clear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  for (const key of Object.keys(values)) delete values[key];
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  expect(listeners.size).toBe(0);
  vi.unstubAllGlobals();
});

describe('options per-domain inheritance', () => {
  it('displays the effective global values and updates when defaults change', async () => {
    Object.assign(values, {
      'default:extEnabled': false,
      'default:iconSize': 'xl',
      'default:iconPack': 'vue',
    });
    await render();
    expect(checkbox().checked).toBe(false);
    expect(
      within(container).getByRole('combobox', { name: 'Icon Size' }).textContent
    ).toBe('Extra Large');
    expect(
      within(container).getByRole('combobox', { name: 'Icon Pack' }).textContent
    ).toBe('Vue');
    expect(within(container).getAllByText('Using default')).toHaveLength(3);

    await act(async () => {
      values['default:extEnabled'] = true;
      for (const listener of listeners)
        listener({ 'default:extEnabled': { newValue: true } }, 'sync');
    });
    expect(checkbox().checked).toBe(true);
    expect(Object.hasOwn(values, `${domain}:extEnabled`)).toBe(false);
  });

  it.each([
    {
      field: 'iconSize',
      label: 'Icon Size',
      current: 'sm',
      option: 'Small',
      next: 'lg',
    },
    {
      field: 'iconPack',
      label: 'Icon Pack',
      current: 'vue',
      option: 'Vue',
      next: 'angular',
    },
  ])(
    'pins the inherited $label by choosing it in the real menu',
    async ({ field, label, current, option, next }) => {
      const globalKey = `default:${field}`;
      const hostKey = `${domain}:${field}`;
      values[globalKey] = current;
      await render();

      const combo = () =>
        within(container).getByRole('combobox', { name: label });
      const list = () => within(document.body).getByRole('listbox');
      await act(async () => fireEvent.mouseDown(combo(), { button: 0 }));
      expect(Object.hasOwn(values, hostKey)).toBe(false);
      await act(async () =>
        fireEvent.click(within(list()).getByRole('option', { name: option }))
      );
      expect(values[hostKey]).toBe(current);

      await act(async () => {
        values[globalKey] = next;
        for (const listener of listeners)
          listener({ [globalKey]: { newValue: next } }, 'sync');
      });
      expect(combo().textContent).toBe(option);
      await act(async () =>
        fireEvent.click(
          within(container).getByRole('button', {
            name: `Use default for ${label}`,
          })
        )
      );
      expect(Object.hasOwn(values, hostKey)).toBe(false);
      expect(combo().textContent).not.toBe(option);
    }
  );

  it.each([true, false])(
    'pins inherited visibility %s without first toggling it',
    async (enabled) => {
      values['default:extEnabled'] = enabled;
      await render();
      expect(checkbox().checked).toBe(enabled);
      expect(Object.hasOwn(values, `${domain}:extEnabled`)).toBe(false);
      await act(async () =>
        fireEvent.click(
          within(container).getByRole('button', {
            name: enabled ? 'Keep enabled' : 'Keep disabled',
          })
        )
      );
      expect(values[`${domain}:extEnabled`]).toBe(enabled);
      await act(async () => {
        values['default:extEnabled'] = !enabled;
        for (const listener of listeners)
          listener({ 'default:extEnabled': { newValue: !enabled } }, 'sync');
      });
      expect(checkbox().checked).toBe(enabled);
    }
  );

  it('can override enabled and return to the default without resetting another field, host, or bindings', async () => {
    const unaffected = {
      'default:extEnabled': false,
      [`${domain}:iconPack`]: 'angular',
      [`${domain}:fileIconBindings`]: { 'sample.txt': 'readme' },
      [`${domain}:folderIconBindings`]: { examples: 'folder-docs' },
      'other.example:extEnabled': true,
    };
    Object.assign(values, unaffected);
    await render();
    await act(async () => fireEvent.click(checkbox()));
    expect(checkbox().checked).toBe(true);
    expect(values[`${domain}:extEnabled`]).toBe(true);

    await act(async () =>
      fireEvent.click(
        within(container).getByRole('button', {
          name: 'Use default for Enable icons',
        })
      )
    );
    expect(checkbox().checked).toBe(false);
    expect(values).toEqual(unaffected);
  });

  it.each([
    { field: 'iconSize', label: 'Icon Size', fallback: 'Small' },
    { field: 'iconPack', label: 'Icon Pack', fallback: 'Vue' },
  ])(
    'only clears the selected $label override',
    async ({ field, label, fallback }) => {
      Object.assign(values, {
        'default:iconSize': 'sm',
        'default:iconPack': 'vue',
        [`${domain}:iconSize`]: 'lg',
        [`${domain}:iconPack`]: 'angular',
        [`${domain}:extEnabled`]: false,
      });
      const retained = { ...values };
      delete retained[`${domain}:${field}`];

      await render();
      await act(async () =>
        fireEvent.click(
          within(container).getByRole('button', {
            name: `Use default for ${label}`,
          })
        )
      );
      expect(
        within(container).getByRole('combobox', { name: label }).textContent
      ).toBe(fallback);
      expect(checkbox().checked).toBe(false);
      expect(values).toEqual(retained);
    }
  );

  it('changing the actual default row updates only hosts without an override', async () => {
    Object.assign(values, {
      'default:extEnabled': false,
      'pinned.example:extEnabled': false,
    });
    await act(async () => {
      root.render(
        <>
          {['default', domain, 'pinned.example'].map((name) => (
            <DomainSettings
              key={name}
              domain={{
                name,
                isCustom: name !== 'default',
                isDefault: name === 'default',
              }}
            />
          ))}
        </>
      );
    });
    const checkboxFor = (name: string) =>
      within(
        within(container).getByRole('group', {
          name: name === 'default' ? 'Global defaults' : `Settings for ${name}`,
        })
      ).getByRole('checkbox', { name: 'Enable icons' }) as HTMLInputElement;
    await act(async () => fireEvent.click(checkboxFor('default')));
    expect(checkboxFor(domain).checked).toBe(true);
    expect(checkboxFor('pinned.example').checked).toBe(false);
    expect(values).toEqual({
      'default:extEnabled': true,
      'pinned.example:extEnabled': false,
    });
  });

  it('recovers from a read failure on a later relevant sync change without a manual retry', async () => {
    Object.assign(values, {
      'default:extEnabled': false,
      [`${domain}:iconPack`]: 'vue',
    });
    let fail!: (cause: Error) => void;
    readDelay.promise = new Promise((_, reject) => {
      fail = reject;
    });
    await render();
    await act(async () => fail(new Error('sync read unavailable')));
    const row = within(container);
    expect(
      row.getByRole('button', { name: 'Retry loading settings' })
    ).toBeTruthy();
    readDelay.promise = undefined;
    const sizeKey = `${domain}:iconSize`;
    await act(async () => {
      for (const listener of listeners) {
        listener({ [sizeKey]: { newValue: 'xl' } }, 'local');
        listener({ 'another.example:iconSize': { newValue: 'xl' } }, 'sync');
      }
    });
    expect(row.queryByRole('checkbox')).toBeNull();
    await act(async () => {
      values[sizeKey] = 'sm';
      for (const listener of listeners)
        listener({ [sizeKey]: { newValue: 'sm' } }, 'sync');
    });
    expect(checkbox().checked).toBe(false);
    expect(row.getByRole('combobox', { name: 'Icon Pack' }).textContent).toBe(
      'Vue'
    );
    expect(row.getByRole('combobox', { name: 'Icon Size' }).textContent).toBe(
      'Small'
    );
  });

  it('does not reapply a stale snapshot after a host override is removed during loading', async () => {
    Object.assign(values, {
      'default:extEnabled': false,
      [`${domain}:extEnabled`]: true,
    });
    let finish!: () => void;
    readDelay.promise = new Promise((resolve) => {
      finish = resolve;
    });
    await render();
    await act(async () => {
      delete values[`${domain}:extEnabled`];
      for (const listener of listeners) {
        listener({ [`${domain}:extEnabled`]: {} }, 'sync');
      }
      finish();
    });
    expect(checkbox().checked).toBe(false);
    expect(within(container).getAllByText('Using default')).toHaveLength(3);
  });

  it('reports an earlier failed setting even when an independent later save succeeds', async () => {
    await render();
    let reject!: (error: Error) => void;
    writeDelay.set(
      `${domain}:extEnabled`,
      new Promise<void>((_, fail) => {
        reject = fail;
      })
    );
    await act(async () => fireEvent.click(checkbox()));
    await act(async () =>
      fireEvent.mouseDown(
        within(container).getByRole('combobox', { name: 'Icon Pack' }),
        { button: 0 }
      )
    );
    await act(async () =>
      fireEvent.click(
        within(document.body).getByRole('option', { name: 'Vue' })
      )
    );
    expect(values[`${domain}:iconPack`]).toBe('vue');
    await act(async () => {
      reject(new Error('storage error'));
    });
    expect(within(container).getByRole('alert').textContent).toContain(
      'Could not save settings'
    );
    expect(checkbox().checked).toBe(true);
    writeDelay.delete(`${domain}:extEnabled`);
    await act(async () => fireEvent.click(checkbox()));
    expect(checkbox().checked).toBe(false);
    expect(within(container).queryByRole('alert')).toBeNull();
  });

  it('a successful reset supersedes earlier failures but not a later edit', async () => {
    let finishReset!: () => void;
    const finalClear = new Promise<void>((resolve) => {
      finishReset = resolve;
    });
    // Pause the final binding clear so a new edit can arrive during reset.
    vi.stubGlobal(
      'navigator',
      Object.create(navigator, {
        locks: {
          value: {
            request: async (name: string, run: () => Promise<void>) => {
              if (name.endsWith(':folderIconBindings')) await finalClear;
              return run();
            },
          },
        },
      })
    );
    const failedEdit = async () => {
      let reject!: (err: Error) => void;
      writeDelay.set(
        `${domain}:extEnabled`,
        new Promise<void>((_, fail) => {
          reject = fail;
        })
      );
      await act(async () => fireEvent.click(checkbox()));
      await act(async () => reject(new Error('save failed')));
      expect(within(container).getByRole('alert')).toBeTruthy();
    };
    const reset = () =>
      window.dispatchEvent(new CustomEvent('RESET_ALL_DOMAINS'));
    values[`${domain}:folderIconBindings`] = { old: 'folder-db' };
    await render();
    await failedEdit();
    await act(async () => {
      reset();
    });
    await failedEdit();
    await act(async () => finishReset());
    expect(values[`${domain}:folderIconBindings`]).toBeUndefined();
    expect(within(container).getByRole('alert')).toBeTruthy();
    await act(async () => {
      reset();
    });
    expect(within(container).queryByRole('alert')).toBeNull();
  });

  it('keeps a later pack choice when an earlier reset has not acknowledged its first removal', async () => {
    vi.stubGlobal('navigator', {
      userAgent: navigator.userAgent,
      locks: { request: (_name: string, run: () => Promise<void>) => run() },
    });
    const packKey = `${domain}:iconPack`;
    const sizeKey = `${domain}:iconSize`;
    values[sizeKey] = 'sm';
    values[packKey] = 'angular';
    let acknowledge!: () => void;
    removeAck.set(
      sizeKey,
      new Promise<void>((resolve) => {
        acknowledge = resolve;
      })
    );
    await render();
    await act(async () => {
      window.dispatchEvent(new CustomEvent('RESET_ALL_DOMAINS'));
    });
    expect(values[sizeKey]).toBeUndefined();
    await act(async () =>
      fireEvent.mouseDown(
        within(container).getByRole('combobox', { name: 'Icon Pack' }),
        { button: 0 }
      )
    );
    await act(async () =>
      fireEvent.click(
        within(document.body).getByRole('option', { name: 'Vue' })
      )
    );
    expect(values[packKey]).toBe('vue');
    await act(async () => acknowledge());
    expect(values[packKey]).toBe('vue');
    expect(within(container).queryByRole('alert')).toBeNull();
  });

  it('keeps the default editor editable without offering host-only reset actions', async () => {
    await render('default');
    expect(checkbox().checked).toBe(true);
    expect(within(container).queryByText('Using default')).toBeNull();
    expect(
      within(container).queryByRole('button', { name: /use default/i })
    ).toBeNull();
    await act(async () => fireEvent.click(checkbox()));
    expect(values['default:extEnabled']).toBe(false);
    expect(checkbox().checked).toBe(false);
  });

  it('does not let a custom host named default mutate the global settings namespace', async () => {
    const original = {
      'default:extEnabled': false,
      'default:iconSize': 'xl',
      'default:iconPack': 'vue',
      'default:fileIconBindings': { 'readme.txt': 'readme' },
      'default:folderIconBindings': { data: 'folder-db' },
    };
    Object.assign(values, original);
    await act(async () => {
      root.render(
        <>
          <div data-testid='global-row'>
            <DomainSettings
              domain={{ name: 'default', isDefault: true, isCustom: false }}
            />
          </div>
          <div data-testid='reserved-host-row'>
            <DomainSettings
              domain={{ name: 'default', isDefault: false, isCustom: true }}
            />
          </div>
        </>
      );
    });
    const row = (testId: string) =>
      within(within(container).getByTestId(testId));
    await act(async () => {
      window.dispatchEvent(new CustomEvent('RESET_ALL_DOMAINS'));
    });
    expect(values).toEqual(original);

    const host = row('reserved-host-row');
    expect(host.queryByRole('checkbox')).toBeNull();
    expect(host.queryByRole('combobox')).toBeNull();
    expect(host.queryByRole('button', { name: /use default/i })).toBeNull();
    expect(
      host.queryByRole('button', { name: 'Configure icon bindings' })
    ).toBeNull();
    expect(
      host.getByRole('button', { name: 'Delete custom domain' })
    ).toBeTruthy();

    // The genuine global row is still editable.
    await act(async () =>
      fireEvent.click(
        row('global-row').getByRole('checkbox', { name: 'Enable icons' })
      )
    );
    expect(values).toEqual({ ...original, 'default:extEnabled': true });
  });
});

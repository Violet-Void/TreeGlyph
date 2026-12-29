import { CssBaseline } from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { useEffect, useMemo, useState } from 'react';
import { type ExplorerBinding, explorerDomain } from '@/lib/explorer-binding';
import {
  readExplorerSetting,
  resetExplorerSetting,
  saveBindingChanges,
} from '@/lib/icon-binding-config';
import { theme } from '@/ui/shared/theme';
import { getListOfFileIcons, getListOfFolderIcons } from '../api/icons';
import { IconPreview } from './icon-settings/icon-preview';

const pageSize = 24;

export function ExplorerBindingEditor({ target }: { target: ExplorerBinding }) {
  const { kind, name } = target;
  const configName =
    kind === 'file' ? 'fileIconBindings' : 'folderIconBindings';
  const [icons] = useState(
    kind === 'file' ? getListOfFileIcons : getListOfFolderIcons
  );
  const [initial, setInitial] =
    useState<Awaited<ReturnType<typeof readExplorerSetting>>>();
  const [icon, setIcon] = useState<string | null>(null);
  const [reset, setReset] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const results = useMemo(
    () => icons.filter((i) => i.includes(query.trim().toLowerCase())),
    [icons, query]
  );
  useEffect(() => {
    let active = true;
    readExplorerSetting(configName, explorerDomain, name)
      .then((binding) => {
        if (!active) return;
        setInitial(binding);
        setIcon(binding.value);
      })
      .catch(() => {
        if (active)
          setError(
            'Could not read the current icon binding. Reopen the picker to retry.'
          );
      });
    return () => {
      active = false;
    };
  }, [configName, name]);
  const aliasBlocksEditing = initial?.aliasConflict === 'edit';
  const save = async () => {
    if (!initial || busy || aliasBlocksEditing) return;
    setBusy(true);
    setError('');
    try {
      if (reset && initial.reset) {
        await resetExplorerSetting(
          configName,
          explorerDomain,
          name,
          initial.value,
          initial.reset
        );
      } else if (!reset && icon && icons.includes(icon)) {
        await saveBindingChanges(
          configName,
          explorerDomain,
          initial.value === null ? {} : { [name]: initial.value },
          { [name]: icon },
          true
        );
      } else return;
      setSaved(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Could not save your icon. Reopen the picker to retry.'
      );
    } finally {
      setBusy(false);
    }
  };
  const showingCurrent =
    icon === initial?.value && initial?.currentValue !== undefined;
  const preview = reset
    ? initial?.reset?.value
    : showingCurrent
      ? initial?.currentValue
      : icon;
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <main className='icon-workbench'>
        <header className='picker-heading'>
          <div>
            <h1>Choose {kind} icon</h1>
            <p>
              All {kind === 'file' ? 'files' : 'folders'} with this name on{' '}
              <b>{explorerDomain}</b>, across repositories. Names are
              case-insensitive.
            </p>
          </div>
        </header>
        <section className='picker-preview' aria-label='Selection preview'>
          <span className='picker-swatch' aria-hidden='true'>
            {preview ? (
              <IconPreview configName={configName} iconName={preview} />
            ) : (
              '↺'
            )}
          </span>
          <div>
            <code>{name}</code>
            <p>
              {aliasBlocksEditing
                ? 'Overlapping folder rules'
                : preview
                  ? `${reset ? 'Default' : showingCurrent ? 'Current' : 'Selected'}: ${preview}`
                  : 'Automatic icon'}
              {reset && ' · Reset on Save'}
            </p>
          </div>
        </section>
        {kind === 'folder' && (
          <p className='picker-scope'>
            Folder rules also match Material aliases, such as{' '}
            <code>scripts</code>, <code>.scripts</code>, <code>_scripts</code>,{' '}
            <code>-scripts</code> and <code>__scripts__</code>.
          </p>
        )}
        {initial?.aliasConflict && (
          <p className='picker-error'>
            {aliasBlocksEditing
              ? 'Another rule covers this folder or one of its aliases. Review your rules in Settings, or check managed rules in browser policy.'
              : 'Reset would conflict with another icon rule. Review your rules in Settings, or check managed rules in browser policy.'}{' '}
            <a href='./options.html' style={{ color: 'var(--active)' }}>
              Open icon settings
            </a>
          </p>
        )}
        {error && (
          <p role='alert' className='picker-error'>
            {error}
          </p>
        )}
        {saved ? (
          <footer>
            <p role='status'>Saved. Reload the explorer to see the new icon.</p>
            <button className='primary' onClick={() => window.close()}>
              Close
            </button>
          </footer>
        ) : (
          <>
            <label className='picker-search'>
              Search icons
              <input
                type='search'
                value={query}
                placeholder={
                  kind === 'file'
                    ? 'Try Python, Markdown, TOML…'
                    : 'Try source, images, archive…'
                }
                onChange={(e) => {
                  setQuery(e.currentTarget.value);
                  setPage(0);
                }}
              />
            </label>
            <div className='picker-count' aria-live='polite'>
              {results.length
                ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, results.length)} of ${results.length} ${kind} icons`
                : 'No matching icons. Try another name.'}
            </div>
            <fieldset
              className='picker-grid'
              disabled={!initial || busy || aliasBlocksEditing}
            >
              <legend>Available icons</legend>
              {results
                .slice(page * pageSize, (page + 1) * pageSize)
                .map((id) => (
                  <label key={id} title={id}>
                    <input
                      type='radio'
                      name='chosen-icon'
                      aria-label={id}
                      checked={Boolean(!reset && icon === id)}
                      onChange={() => {
                        setIcon(id);
                        setReset(false);
                      }}
                    />
                    <span aria-hidden='true'>
                      <IconPreview configName={configName} iconName={id} />
                    </span>
                    <span>{id}</span>
                  </label>
                ))}
            </fieldset>
            {results.length > pageSize && (
              <nav aria-label='Icon pages' className='picker-pages'>
                <button disabled={!page} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <button
                  disabled={(page + 1) * pageSize >= results.length}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </nav>
            )}
            {reset && (
              <p className='picker-scope' role='status'>
                {initial?.reset?.source === 'inherit'
                  ? 'Save restores live inheritance from the default domain. No other GitHub-specific choices will be removed.'
                  : initial?.reset?.source === 'copy'
                    ? 'Save copies the current default icon into GitHub’s separate bindings. Future default changes won’t update this copy.'
                    : 'Save removes this GitHub binding. The remaining rules and theme choose the icon; other bindings stay as they are.'}
              </p>
            )}
            <footer>
              <button
                disabled={!initial?.reset || reset || busy}
                onClick={() => setReset(true)}
              >
                Reset to default
              </button>
              <span />
              <button disabled={busy} onClick={() => window.close()}>
                Cancel
              </button>
              <button
                className='primary'
                disabled={
                  !initial ||
                  busy ||
                  aliasBlocksEditing ||
                  (!reset && (!icon || icon === initial.value))
                }
                onClick={save}
              >
                Save
              </button>
            </footer>
          </>
        )}
      </main>
    </ThemeProvider>
  );
}

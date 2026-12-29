import { Button, Typography } from '@mui/material';
import { CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { clearConfig, type DisplaySetting, setConfig } from '@/lib/user-config';
import { Domain } from '@/models';
import { DomainSettingsControls } from '../../shared/domain-settings-controls';
import { DomainActions } from './domain-actions';
import { DomainName } from './domain-name';
import { useDisplaySettings } from './use-display-settings';

export function DomainSettings({
  domain,
  deleteDomain,
}: {
  domain: Domain;
  deleteDomain?: () => void;
}) {
  const reservedHost = !domain.isDefault && domain.name === 'default';
  const { loaded, failed, retry, effective, hasOverride } = useDisplaySettings(
    domain.name
  );
  const [writeFailed, setWriteFailed] = useState(false);

  const save = (request: Promise<void>) => {
    setWriteFailed(false);
    void request.catch(() => setWriteFailed(true));
  };

  useEffect(() => {
    if (domain.isDefault || reservedHost) return;
    const resetAll = async () => {
      setWriteFailed(false);
      try {
        await clearConfig('iconSize', domain.name);
        await clearConfig('iconPack', domain.name);
        await clearConfig('extEnabled', domain.name);
        await clearConfig('fileIconBindings', domain.name);
        await clearConfig('folderIconBindings', domain.name);
      } catch {
        setWriteFailed(true);
      }
    };
    window.addEventListener('RESET_ALL_DOMAINS', resetAll);
    return () => window.removeEventListener('RESET_ALL_DOMAINS', resetAll);
  }, [domain.isDefault, domain.name, reservedHost]);

  const [windowWidth, setWindowWidth] = useState(window.innerWidth);

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const breakpointWidth = 1024;

  const styles: CSSProperties = {
    display: 'grid',
    gridTemplateColumns:
      windowWidth <= breakpointWidth ? '1fr 1fr' : '2fr 1fr 1fr 1fr .5fr',
    color: 'text.primary',
    alignItems: 'center',
    fontSize: '1rem',
    padding: windowWidth <= breakpointWidth ? '0' : '0.5rem 1.5rem',
    gap: windowWidth <= breakpointWidth ? '0.5rem' : '1.5rem',
  };

  const withInheritance = (
    field: DisplaySetting,
    label: string,
    input: ReactNode
  ) => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        minWidth: 0,
      }}
    >
      {input}
      {hasOverride(field) ? (
        <Button
          size='small'
          aria-label={`Use default for ${label}`}
          onClick={() => save(clearConfig(field, domain.name))}
        >
          Use default
        </Button>
      ) : (
        <>
          <Typography
            sx={{ display: 'block' }}
            variant='caption'
            color='text.secondary'
          >
            Using default
          </Typography>
          {field === 'extEnabled' && (
            <Button
              size='small'
              onClick={() =>
                save(setConfig(field, effective(field), domain.name))
              }
            >
              {effective(field) ? 'Keep enabled' : 'Keep disabled'}
            </Button>
          )}
        </>
      )}
    </div>
  );

  return (
    <div
      style={styles}
      role='group'
      aria-label={
        reservedHost
          ? 'Settings for custom host default'
          : `Settings for ${domain.name}`
      }
    >
      <DomainName domain={domain} />
      {reservedHost ? (
        <Typography variant='body2'>
          The hostname “default” uses the shared settings above. Separate
          overrides are not available for this host.
        </Typography>
      ) : loaded ? (
        <DomainSettingsControls
          iconSize={effective('iconSize')}
          iconPack={effective('iconPack')}
          extensionEnabled={effective('extEnabled')}
          changeVisibility={(value) =>
            save(setConfig('extEnabled', value, domain.name))
          }
          changeIconSize={(value) =>
            save(setConfig('iconSize', value, domain.name))
          }
          changeIconPack={(value) =>
            save(setConfig('iconPack', value, domain.name))
          }
          isInherited={(field) => !domain.isDefault && !hasOverride(field)}
          renderField={domain.isDefault ? undefined : withInheritance}
        />
      ) : failed ? (
        <Button onClick={retry}>Retry loading settings</Button>
      ) : (
        <span role='status'>Loading settings…</span>
      )}
      <DomainActions
        domain={domain}
        deleteDomain={deleteDomain}
        allowIconBindings={!reservedHost}
      />
      {writeFailed && (
        <span role='alert'>Could not save settings. Please try again.</span>
      )}
    </div>
  );
}

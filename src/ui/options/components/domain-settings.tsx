import { Box, Button, Paper, Typography } from '@mui/material';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { clearConfig, type DisplaySetting, setConfig } from '@/lib/user-config';
import { Domain } from '@/models';
import { DomainSettingsControls } from '../../shared/domain-settings-controls';
import { PackPreview } from '../../shared/pack-preview';
import { DomainActions } from './domain-actions';
import { DomainName } from './domain-name';
import { useDisplaySettings } from './use-display-settings';

export function DomainSettings({
  domain,
  deleteDomain,
  compact = false,
}: {
  domain: Domain;
  deleteDomain?: () => void;
  compact?: boolean;
}) {
  const reservedHost = !domain.isDefault && domain.name === 'default';
  const { loaded, failed, retry, effective, hasOverride } = useDisplaySettings(
    domain.name
  );
  const [writeFailed, setWriteFailed] = useState(false);
  const latestWrite = useRef(0);

  const save = (request: Promise<void>) => {
    const attempt = ++latestWrite.current;
    setWriteFailed(false);
    void request.catch(() => {
      if (latestWrite.current === attempt) setWriteFailed(true);
    });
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

  const withInheritance = (
    field: DisplaySetting,
    label: string,
    input: ReactNode
  ) => (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        minWidth: 0,
        gridColumn: field === 'extEnabled' ? '1 / -1' : undefined,
      }}
    >
      {input}
      {domain.isDefault ? null : hasOverride(field) ? (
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
    </Box>
  );

  return (
    <Paper
      variant='outlined'
      sx={{
        p: compact ? 1.5 : 2,
        borderRadius: 3,
        minWidth: 0,
        display: 'grid',
        alignContent: 'start',
        gap: compact ? 1 : 1.5,
      }}
      role='group'
      aria-label={
        reservedHost
          ? 'Settings for custom host default'
          : `Settings for ${domain.name}`
      }
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          minWidth: 0,
        }}
      >
        <DomainName domain={domain} />
        {!compact && (
          <DomainActions
            domain={domain}
            deleteDomain={deleteDomain}
            allowIconBindings={!reservedHost}
          />
        )}
      </Box>
      {domain.isDefault && !compact && (
        <Typography variant='body2' color='text.secondary'>
          Applied to all supported sites unless overridden.
        </Typography>
      )}
      {reservedHost ? (
        <Typography variant='body2'>
          The hostname “default” uses the shared settings above. Separate
          overrides are not available for this host.
        </Typography>
      ) : loaded ? (
        <>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: compact ? 1 : 1.5,
              alignItems: 'start',
            }}
          >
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
              renderField={withInheritance}
            />
          </Box>
          {!compact && (
            <PackPreview
              pack={effective('iconPack')}
              size={effective('iconSize')}
            />
          )}
        </>
      ) : failed ? (
        <Button onClick={retry}>Retry loading settings</Button>
      ) : (
        <span role='status'>Loading settings…</span>
      )}
      {writeFailed && (
        <span role='alert'>Could not save settings. Please try again.</span>
      )}
    </Paper>
  );
}

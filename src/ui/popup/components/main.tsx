import SettingsIcon from '@mui/icons-material/Settings';
import {
  CssBaseline,
  IconButton,
  Paper,
  Tooltip,
  Typography,
} from '@mui/material';
import Box from '@mui/material/Box';
import { useEffect, useState } from 'react';
import Browser from 'webextension-polyfill';
import { Logo } from '@/ui/shared/logo';
import { AppearanceControl } from '@/ui/shared/appearance-control';
import { TreeGlyphTheme } from '@/ui/shared/theme';
import { Footer } from '../../shared/footer';
import { getCurrentTab } from '../api/helper';
import { checkPageState, PageState } from '../api/page-state';
import { guessProvider } from '../api/provider';
import { AddProvider } from './add-provider';
import { AskForAccess } from './ask-for-access';
import { DomainSettings } from '@/ui/options/components/domain-settings';
import { LoadingSpinner } from './loading-spinner';

function SettingsPopup() {
  const [page, setPage] = useState<{
    tab: Browser.Tabs.Tab;
    state: PageState;
    domain: string;
    suggestedProvider: string;
  } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    const load = async () => {
      const tab = await getCurrentTab();
      // One tab snapshot for the permission check, injection, and settings.
      // An abandoned mount must not start a second registration.
      if (!current) return;
      const state = await checkPageState(tab);
      if (!current) return;
      const match =
        state === PageState.HasAccess ? await guessProvider(tab) : '';
      if (current) {
        setPage({
          tab,
          state,
          domain:
            state !== PageState.NotSupported && tab.url
              ? new URL(tab.url).hostname
              : '',
          suggestedProvider: typeof match === 'string' ? match : '',
        });
      }
    };
    void load().catch(() => {
      if (current) setLoadError(true);
    });
    return () => {
      current = false;
    };
  }, [revision]);

  const reload = () => {
    setPage(null);
    setLoadError(false);
    setRevision((value) => value + 1);
  };

  const openOptions = () => {
    Browser.runtime.openOptionsPage();
  };

  return (
    <Box
      sx={{
        // Let the browser size its toolbar and scroll the document. An inner
        // scroll box can hide the last controls on a short display.
        width: '22rem',
        color: 'text.primary',
        bgcolor: 'background.default',
        p: 1.5,
      }}
    >
      <Paper
        variant='outlined'
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 2,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          borderRadius: 3,
          px: 1.25,
          py: 0.75,
          mb: 1.5,
        }}
      >
        <Logo />
        <Box sx={{ flex: 1 }}>
          <Typography
            variant='subtitle1'
            component='h1'
            sx={{ fontWeight: 700, lineHeight: 1.25 }}
          >
            TreeGlyph
          </Typography>
          <Typography variant='caption' color='text.secondary'>
            Quick settings
          </Typography>
        </Box>
        <Tooltip title='Open all settings'>
          <IconButton
            aria-label='Open options'
            onClick={openOptions}
            size='small'
          >
            <SettingsIcon />
          </IconButton>
        </Tooltip>
      </Paper>

      <Box sx={{ display: 'grid', gap: 1.5 }}>
        {page?.state === PageState.Supported && (
          <DomainSettings
            key={page.domain}
            domain={{ name: page.domain, isDefault: false, isCustom: false }}
            compact
          />
        )}
        {(page?.state === PageState.NotSupported || loadError) && (
          <Box sx={{ px: 1, py: 0.5 }} role='status'>
            <Typography variant='subtitle2'>
              {loadError
                ? 'Could not read the active page'
                : 'No site controls on this page'}
            </Typography>
            <Typography variant='caption' color='text.secondary'>
              Global settings still apply to supported sites.
            </Typography>
          </Box>
        )}
        {page?.state === PageState.AskForAccess && (
          <Paper variant='outlined' sx={{ borderRadius: 3 }}>
            <AskForAccess tab={page.tab} onAccessGranted={reload} />
          </Paper>
        )}
        {page?.state === PageState.HasAccess && (
          <Paper variant='outlined' sx={{ borderRadius: 3 }}>
            <AddProvider
              domain={page.domain}
              suggestedProvider={page.suggestedProvider}
            />
          </Paper>
        )}
        {!page && !loadError && <LoadingSpinner />}
        <Paper
          variant='outlined'
          sx={{ p: 1.5, borderRadius: 3, display: 'grid', gap: 1 }}
        >
          <Typography variant='subtitle2'>Appearance</Typography>
          <AppearanceControl />
        </Paper>
        <DomainSettings
          domain={{ name: 'default', isDefault: true, isCustom: false }}
          compact
        />
        <Typography variant='caption' color='text.secondary' sx={{ px: 1 }}>
          Global icon defaults apply on any supported site unless you override
          them. Reload open tabs after changing visibility or the icon pack.
        </Typography>
      </Box>
      <Footer />
    </Box>
  );
}

export default function Main() {
  return (
    <TreeGlyphTheme>
      <CssBaseline enableColorScheme />
      <SettingsPopup />
    </TreeGlyphTheme>
  );
}

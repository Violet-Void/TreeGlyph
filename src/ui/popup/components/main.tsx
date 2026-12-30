import SettingsIcon from '@mui/icons-material/Settings';
import {
  AppBar,
  CssBaseline,
  IconButton,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material';
import Box from '@mui/material/Box';
import { SxProps, Theme } from '@mui/material/styles';
import { useEffect, useState } from 'react';
import Browser from 'webextension-polyfill';
import { Logo } from '@/ui/shared/logo';
import { TreeGlyphTheme } from '@/ui/shared/theme';
import { Footer } from '../../shared/footer';
import { getCurrentTab } from '../api/helper';
import { checkPageState, PageState } from '../api/page-state';
import { guessProvider } from '../api/provider';
import { AddProvider } from './add-provider';
import { AskForAccess } from './ask-for-access';
import { DomainSettings } from './domain-settings';
import { LoadingSpinner } from './loading-spinner';
import { NotSupported } from './not-supported';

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

  const containerStyles: SxProps<Theme> = {
    width: '20rem',
    color: 'text.primary',
    borderRadius: 0,
    bgcolor: 'background.default',
    minHeight: '10rem',
  };

  const toolbarStyles: SxProps<Theme> = {
    display: 'flex',
    justifyContent: 'space-between',
    width: '100%',
    alignItems: 'center',
    boxSizing: 'border-box',
  };

  return (
    <Box sx={containerStyles}>
      <AppBar position='static'>
        <Toolbar sx={toolbarStyles}>
          <Logo />
          <Typography variant='h6' component='div'>
            TreeGlyph
          </Typography>
          <Tooltip title='Configure Domains'>
            <IconButton aria-label='Open options' onClick={openOptions}>
              <SettingsIcon style={{ color: 'white' }} />
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      {page?.state === PageState.Supported && (
        <DomainSettings domain={page.domain} />
      )}
      {(page?.state === PageState.NotSupported || loadError) && (
        <NotSupported />
      )}
      {page?.state === PageState.AskForAccess && (
        <AskForAccess tab={page.tab} onAccessGranted={reload} />
      )}
      {page?.state === PageState.HasAccess && (
        <AddProvider
          domain={page.domain}
          suggestedProvider={page.suggestedProvider}
        />
      )}
      {!page && !loadError && <LoadingSpinner />}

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

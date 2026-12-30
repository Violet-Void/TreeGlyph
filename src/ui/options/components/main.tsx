import { Button, CssBaseline, Paper, Typography } from '@mui/material';
import Box from '@mui/material/Box';
import { useEffect, useState } from 'react';
import { removeCustomProvider } from '@/lib/custom-providers';
import { Domain } from '@/models';
import { removeGitProvider } from '@/providers';
import { Logo } from '@/ui/shared/logo';
import { AppearanceControl } from '@/ui/shared/appearance-control';
import { TreeGlyphTheme } from '@/ui/shared/theme';
import { Footer } from '../../shared/footer';
import { getDomains } from '../api/domains';
import { ConfirmDialog } from './confirm-dialog';
import { DomainSettings } from './domain-settings';
import { PickerLauncher } from './picker-launcher';

function Options() {
  const [customDomains, setCustomDomains] = useState<Domain[]>([]);
  const [defaultDomain, setDefaultDomain] = useState<Domain>();
  const [initialDomains, setInitialDomains] = useState<Domain[]>([]);
  const [showResetConfirmDialog, setShowResetConfirmDialog] = useState(false);

  useEffect(() => {
    updateDomains();
  }, []);

  const resetAll = async () => {
    const event = new CustomEvent('RESET_ALL_DOMAINS');
    window.dispatchEvent(event);
  };

  const updateDomains = () => {
    return getDomains().then((domains) => {
      const customDomainsList = domains.filter((domain) => domain.isCustom);
      const initialDomainList = domains.filter(
        (domain) => !domain.isCustom && !domain.isDefault
      );
      const defaultDomain = domains.find((domain) => domain.isDefault);

      setCustomDomains(customDomainsList);
      setInitialDomains(initialDomainList);
      setDefaultDomain(defaultDomain);
    });
  };

  const deleteDomain = async (domain: Domain) => {
    await removeCustomProvider(domain.name);
    await removeGitProvider(domain.name);
    await updateDomains();
  };

  const domainGrid = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 400px), 1fr))',
    gap: 1.5,
  };
  return (
    <>
      <Box
        sx={{
          maxWidth: 1160,
          mx: 'auto',
          px: { xs: 2, sm: 3 },
          py: 2,
          color: 'text.primary',
        }}
      >
        <Paper
          component='header'
          variant='outlined'
          sx={{
            position: 'sticky',
            top: 8,
            zIndex: 2,
            borderRadius: 3,
            display: 'flex',
            alignItems: 'center',
            gap: 1.25,
            px: 2,
            py: 1.25,
            mb: 3,
          }}
        >
          <Logo />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant='h6'
              component='h1'
              sx={{
                fontWeight: 700,
                letterSpacing: '-.025em',
                lineHeight: 1.25,
              }}
            >
              TreeGlyph
            </Typography>
            <Typography variant='caption' color='text.secondary'>
              Extension settings
            </Typography>
          </Box>
          <Button
            variant='outlined'
            size='small'
            onClick={() => setShowResetConfirmDialog(true)}
          >
            Reset all
          </Button>
        </Paper>

        <Box sx={{ display: 'grid', gap: 2 }}>
          <Box sx={{ ...domainGrid, alignItems: 'stretch' }}>
            <Paper
              variant='outlined'
              sx={{
                borderRadius: 3,
                p: { xs: 2, sm: 2.5 },
                display: 'grid',
                gap: 1.5,
              }}
            >
              <Typography component='h2' variant='h6' sx={{ fontWeight: 650 }}>
                Appearance
              </Typography>
              <Typography variant='body2' color='text.secondary'>
                Choose the palette for TreeGlyph across its extension surfaces
                and repository sidebar.
              </Typography>
              <Box sx={{ width: { xs: '100%', sm: 300 } }}>
                <AppearanceControl />
              </Box>
              <PickerLauncher />
            </Paper>
            {defaultDomain && <DomainSettings domain={defaultDomain} />}
          </Box>
          <Box>
            <Typography component='h2' variant='h6' sx={{ mb: 0.5 }}>
              Supported sites
            </Typography>
            <Typography variant='body2' color='text.secondary'>
              Override the defaults for individual sites. Reload open repository
              tabs after changing visibility or the icon pack.
            </Typography>
          </Box>
          <Box sx={domainGrid}>
            {initialDomains.map((domain) => (
              <DomainSettings key={domain.name} domain={domain} />
            ))}
          </Box>
          {customDomains.length > 0 && (
            <Typography component='h2' variant='h6'>
              Custom domains
            </Typography>
          )}
          {customDomains.length > 0 && (
            <Box sx={domainGrid}>
              {customDomains.map((domain) => (
                <DomainSettings
                  key={domain.name}
                  domain={domain}
                  deleteDomain={() => deleteDomain(domain)}
                />
              ))}
            </Box>
          )}
          <Typography variant='body2' color='text.secondary'>
            Use the gear in the repository sidebar for navigation settings.
          </Typography>
        </Box>
        <Footer />
      </Box>

      {/* Dialogs */}

      <ConfirmDialog
        title='Reset all domains'
        message={`Are you sure to reset all domain settings to the settings of the default domain? It will also put the icon bindings to the default domain.`}
        onConfirm={() => {
          resetAll();
          setShowResetConfirmDialog(false);
        }}
        onCancel={() => {
          setShowResetConfirmDialog(false);
        }}
        show={showResetConfirmDialog}
      />
    </>
  );
}

export default function Main() {
  return (
    <TreeGlyphTheme>
      <CssBaseline enableColorScheme />
      <Options />
    </TreeGlyphTheme>
  );
}

import { Box, Button, Typography } from '@mui/material';
import type Browser from 'webextension-polyfill';
import { requestAccess } from '../api/access';

export function AskForAccess({
  tab,
  onAccessGranted,
}: {
  tab: Browser.Tabs.Tab;
  onAccessGranted: () => void;
}) {
  return (
    <Box sx={{ p: 2 }}>
      <Typography variant='body1'>
        This page requires access to display icons. Please click the button
        below to grant access.
      </Typography>
      <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
        <Button
          variant='contained'
          onClick={() => {
            requestAccess(tab).then((granted) => {
              if (granted) onAccessGranted();
            });
          }}
        >
          Grant Access
        </Button>
      </Box>
    </Box>
  );
}

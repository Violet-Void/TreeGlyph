import { Box, Link, Typography } from '@mui/material';
import Browser from 'webextension-polyfill';

export function Footer() {
  const { version } = Browser.runtime.getManifest();
  return (
    <Box
      sx={{
        display: 'flex',
        gap: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 2,
      }}
    >
      <Typography variant='caption'>TreeGlyph v{version}</Typography>
      <Link href='help.html' target='_blank' rel='noopener noreferrer'>
        Help and credits
      </Link>
    </Box>
  );
}

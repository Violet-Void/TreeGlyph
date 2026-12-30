import PublicIcon from '@mui/icons-material/Public';
import { Typography } from '@mui/material';
import { CSSProperties } from 'react';

export function DomainName({ name }: { name: string }) {
  const styles: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '.5rem',
    fontWeight: 600,
  };

  return (
    <Typography
      component='div'
      color='textPrimary'
      sx={{ minWidth: 0, overflowWrap: 'anywhere' }}
    >
      <div style={styles}>
        <PublicIcon />
        <span>{name}</span>
      </div>
    </Typography>
  );
}

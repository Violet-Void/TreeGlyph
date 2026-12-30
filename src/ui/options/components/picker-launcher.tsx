import { Button, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import {
  type ExplorerBinding,
  explorerBindingHash,
  isExplorerBinding,
} from '@/lib/explorer-binding';

// Icon editing belongs to TreeGlyph settings, not to the host page's file links.
export function PickerLauncher() {
  const [kind, setKind] = useState<ExplorerBinding['kind']>('file');
  const [name, setName] = useState('');
  const target = { kind, name };
  return (
    <section aria-label='GitHub icon picker'>
      <Typography component='h2' variant='h6' sx={{ mt: 2 }}>
        GitHub icon picker
      </Typography>
      <Typography variant='body2' color='text.secondary' sx={{ mb: 1 }}>
        Choose an icon for a file or folder name across github.com repositories.
      </Typography>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        useFlexGap
        sx={{ alignItems: { sm: 'center' }, flexWrap: 'wrap' }}
      >
        <TextField
          select
          size='small'
          label='Item type'
          sx={{ minWidth: 96 }}
          value={kind}
          slotProps={{ select: { native: true } }}
          onChange={(event) =>
            setKind(event.target.value === 'folder' ? 'folder' : 'file')
          }
        >
          <option value='file'>File</option>
          <option value='folder'>Folder</option>
        </TextField>
        <TextField
          size='small'
          label='Exact name'
          sx={{ flex: 1, minWidth: 120 }}
          placeholder={kind === 'file' ? 'README.md' : 'scripts'}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Button
          component='a'
          target='_blank'
          rel='noopener noreferrer'
          variant='outlined'
          sx={{ whiteSpace: 'nowrap' }}
          disabled={!isExplorerBinding(target)}
          href={
            isExplorerBinding(target)
              ? './options.html' + explorerBindingHash(target)
              : undefined
          }
        >
          Choose icon
        </Button>
      </Stack>
    </section>
  );
}

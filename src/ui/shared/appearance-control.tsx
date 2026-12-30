import { TextField } from '@mui/material';
import { useRef, useState } from 'react';
import {
  appearanceLabels,
  appearanceOptions,
  isAppearance,
} from '@/shared/appearance';
import { appearanceStore, useAppearance } from './theme';

// Both extension-owned surfaces share the same preference store and latest-save
// error semantics; the current web tab is irrelevant to appearance settings.
export function AppearanceControl() {
  const appearance = useAppearance();
  const latestSave = useRef(0);
  const [appearanceError, setAppearanceError] = useState(false);
  return (
    <TextField
      select
      fullWidth
      label='TreeGlyph appearance'
      size='small'
      value={appearance}
      slotProps={{ select: { native: true } }}
      error={appearanceError}
      helperText={
        appearanceError
          ? 'Could not save your appearance. Try again.'
          : undefined
      }
      onChange={(event) => {
        const value = event.target.value;
        if (!isAppearance(value)) return;
        const attempt = ++latestSave.current;
        setAppearanceError(false);
        void appearanceStore.set(value).catch(() => {
          if (latestSave.current === attempt) setAppearanceError(true);
        });
      }}
    >
      {appearanceOptions.map((key) => (
        <option key={key} value={key}>
          {appearanceLabels[key]}
        </option>
      ))}
    </TextField>
  );
}

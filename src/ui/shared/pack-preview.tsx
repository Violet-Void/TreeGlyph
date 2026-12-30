import { Box, Stack, Typography, useTheme } from '@mui/material';
import type { IconPackValue } from 'material-icon-theme';
import type { IconSize } from '@/lib/icon-sizes';
import { hardDefaults } from '@/lib/user-config';
import packPreviews from '@/pack-previews.json';

function samplesFor(pack: IconPackValue) {
  return packPreviews[
    Object.hasOwn(packPreviews, pack) ? pack : hardDefaults.iconPack
  ];
}
const sizes: Record<string, number> = { sm: 17.5, md: 20, lg: 22.5, xl: 25 };

export function PackSwatches({ pack }: { pack: IconPackValue }) {
  const light = useTheme().palette.mode === 'light';
  const samples = samplesFor(pack);
  return (
    <Stack
      direction='row'
      spacing={0.75}
      sx={{ alignItems: 'center' }}
      aria-hidden='true'
    >
      {[samples[0], samples[samples.length - 1]].map((sample) => {
        const asset = light ? sample.light : sample.dark;
        return (
          <img
            key={sample.name}
            src={`./${asset}`}
            alt=''
            width={20}
            height={20}
          />
        );
      })}
    </Stack>
  );
}

export function PackPreview({
  pack = hardDefaults.iconPack,
  size = hardDefaults.iconSize,
}: {
  pack?: IconPackValue;
  size?: IconSize;
}) {
  const light = useTheme().palette.mode === 'light';
  const samples = samplesFor(pack);
  const width = Object.hasOwn(sizes, size) ? sizes[size] : sizes.md;
  return (
    <Box
      aria-label='Standard icon pack preview'
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        px: 1.5,
        py: 1,
        bgcolor: 'action.hover',
      }}
    >
      <Typography
        variant='caption'
        color='text.secondary'
        sx={{ display: 'block', mb: 0.75 }}
      >
        Pack preview · standard icons
      </Typography>
      <Stack
        direction='row'
        useFlexGap
        spacing={1.5}
        sx={{ flexWrap: 'wrap', alignItems: 'center' }}
      >
        {samples.map((sample) => {
          const asset = light ? sample.light : sample.dark;
          return (
            <Stack
              key={sample.name}
              direction='row'
              spacing={0.5}
              sx={{ alignItems: 'center', minWidth: 0 }}
            >
              <img
                src={`./${asset}`}
                alt={`${sample.name} icon`}
                width={width}
                height={width}
                style={{
                  display: 'block',
                  width: `${width}px`,
                  height: `${width}px`,
                }}
              />
              <Typography variant='caption' sx={{ overflowWrap: 'anywhere' }}>
                {sample.name}
              </Typography>
            </Stack>
          );
        })}
      </Stack>
    </Box>
  );
}

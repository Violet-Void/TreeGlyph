import { Box, Stack, Typography, useTheme } from '@mui/material';
import {
  generateManifest,
  type IconPackValue,
  type Manifest,
} from 'material-icon-theme';
import type { IconSize } from '@/lib/icon-sizes';
import { hardDefaults } from '@/lib/user-config';
import { getIconFileName } from '@/ui/options/api/icons';

// Stock associations, not per-filename user overrides. Showing the same names
// makes comparisons meaningful, and the final example highlights each pack.
type Sample = { name: string; folder?: boolean };
const commonSamples: Sample[] = [
  { name: 'components', folder: true },
  { name: 'store', folder: true },
  { name: 'app.tsx' },
];
const specialSamples: Record<IconPackValue, Sample> = {
  '': { name: 'README.md' },
  angular: { name: 'app.component.ts' },
  // biome-ignore lint/style/useNamingConvention: pinned Material icon pack ID.
  angular_ngrx: { name: 'effects', folder: true },
  nest: { name: 'main.controller.ts' },
  react: { name: 'routes', folder: true },
  // biome-ignore lint/style/useNamingConvention: pinned Material icon pack ID.
  react_redux: { name: 'reducers', folder: true },
  roblox: { name: 'default.project.json' },
  qwik: { name: 'index.tsx' },
  vue: { name: 'directives', folder: true },
  // biome-ignore lint/style/useNamingConvention: pinned Material icon pack ID.
  vue_vuex: { name: 'modules', folder: true },
  bashly: { name: 'settings.yml' },
};
// The supported packs and empty pack keep the manifest cache bounded even across many
// domain cards; it never includes private repository names or user bindings.
const manifests = new Map<IconPackValue, Manifest>();
function validPack(pack: IconPackValue): IconPackValue {
  return Object.hasOwn(specialSamples, pack) ? pack : hardDefaults.iconPack;
}
function manifestFor(pack: IconPackValue) {
  let manifest = manifests.get(pack);
  if (!manifest) {
    manifest = generateManifest({ activeIconPack: pack });
    manifests.set(pack, manifest);
  }
  return manifest;
}
function own(map: Record<string, string> | undefined, key: string) {
  return map && Object.hasOwn(map, key) ? map[key] : undefined;
}
function matchedAsset(manifest: Manifest, sample: Sample, light: boolean) {
  const palette = light ? manifest.light : undefined;
  const name = sample.name.toLowerCase();
  if (sample.folder) {
    const stock = own(manifest.folderNames, name) ?? 'folder';
    const icon = own(palette?.folderNames, name) ?? stock;
    return (
      getIconFileName(icon, light) ??
      getIconFileName(stock, light) ??
      'folder.svg'
    );
  }
  const extensions = name
    .split('.')
    .slice(1)
    .map((_, i, parts) => parts.slice(i).join('.'));
  const exact = own(manifest.fileNames, name);
  const extension = extensions.find(
    (key) => own(manifest.fileExtensions, key) || own(manifest.languageIds, key)
  );
  const stock =
    exact ??
    (extension
      ? (own(manifest.fileExtensions, extension) ??
        own(manifest.languageIds, extension))
      : undefined) ??
    'file';
  const icon =
    (exact
      ? own(palette?.fileNames, name)
      : extension
        ? (own(palette?.fileExtensions, extension) ??
          own(palette?.languageIds, extension))
        : undefined) ?? stock;
  return (
    getIconFileName(icon, light) ?? getIconFileName(stock, light) ?? 'file.svg'
  );
}
const sizes: Record<string, number> = { sm: 17.5, md: 20, lg: 22.5, xl: 25 };

export function PackSwatches({ pack }: { pack: IconPackValue }) {
  const light = useTheme().palette.mode === 'light';
  pack = validPack(pack);
  const manifest = manifestFor(pack);
  return (
    <Stack
      direction='row'
      spacing={0.75}
      sx={{ alignItems: 'center' }}
      aria-hidden='true'
    >
      {[commonSamples[0], specialSamples[pack]].map((sample) => {
        const asset = matchedAsset(manifest, sample, light);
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
  pack = validPack(pack);
  const manifest = manifestFor(pack);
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
        {[...commonSamples, specialSamples[pack]].map((sample) => {
          const asset = matchedAsset(manifest, sample, light);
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

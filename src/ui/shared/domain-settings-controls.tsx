import {
  Box,
  Checkbox,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
} from '@mui/material';
import { availableIconPacks, IconPackValue } from 'material-icon-theme';
import { type ReactNode, useId } from 'react';
import { IconSize, iconSizes } from '@/lib/icon-sizes';
import { type DisplaySetting, hardDefaults } from '@/lib/user-config';
import { PackSwatches } from './pack-preview';
import { snakeToTitleCase } from './utils';

type DomainSettingsControls = {
  extensionEnabled: boolean;
  iconSize: IconSize | undefined;
  iconPack: IconPackValue | undefined;
  isInherited?: (field: DisplaySetting) => boolean;
  renderField?: (
    field: DisplaySetting,
    label: string,
    input: ReactNode
  ) => ReactNode;
  changeVisibility: (visible: boolean) => void;
  changeIconSize: (iconSize: IconSize) => void;
  changeIconPack: (iconPack: IconPackValue) => void;
};

export function DomainSettingsControls({
  extensionEnabled,
  iconSize,
  iconPack,
  changeVisibility,
  changeIconSize,
  changeIconPack,
  isInherited,
  renderField = (_field, _label, input) => input,
}: DomainSettingsControls) {
  const id = useId();
  // An inherited value is a preview, not a local selection. MUI only
  // fires onChange when the chosen value differs from the Select value.
  const inheritedSize = isInherited?.('iconSize');
  const inheritedPack = isInherited?.('iconPack');
  const displayIconSize = (iconSize: IconSize) => {
    switch (iconSize) {
      case 'sm':
        return 'Small';
      case 'md':
        return 'Medium';
      case 'lg':
        return 'Large';
      case 'xl':
        return 'Extra Large';
    }
  };

  return (
    <>
      {renderField(
        'extEnabled',
        'Enable icons',
        <FormControlLabel
          control={
            <Checkbox
              checked={extensionEnabled ?? hardDefaults.extEnabled}
              onChange={(e) => changeVisibility(e.target.checked)}
            />
          }
          label='Enable icons'
        />
      )}
      {renderField(
        'iconSize',
        'Icon Size',
        <FormControl fullWidth size='small'>
          <InputLabel
            id={`${id}-size-label`}
            shrink={inheritedSize || undefined}
          >
            Icon Size
          </InputLabel>
          <Select
            id={`${id}-size`}
            labelId={`${id}-size-label`}
            label='Icon Size'
            value={inheritedSize ? '' : iconSize}
            displayEmpty={inheritedSize}
            renderValue={
              inheritedSize
                ? () => displayIconSize(iconSize ?? hardDefaults.iconSize)
                : undefined
            }
            onChange={(e) => changeIconSize(e.target.value as IconSize)}
          >
            {iconSizes.map((size) => (
              <MenuItem key={size} value={size}>
                {displayIconSize(size)}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      )}
      {renderField(
        'iconPack',
        'Icon Pack',
        <FormControl fullWidth size='small'>
          <InputLabel
            id={`${id}-pack-label`}
            shrink={inheritedPack || undefined}
          >
            Icon Pack
          </InputLabel>
          <Select
            id={`${id}-pack`}
            labelId={`${id}-pack-label`}
            label='Icon Pack'
            value={inheritedPack ? '' : iconPack}
            displayEmpty={inheritedPack}
            // Swatches stay in the menu and the live preview, not the narrow
            // closed select; every pack name must remain readable.
            renderValue={() =>
              snakeToTitleCase(iconPack ?? hardDefaults.iconPack)
            }
            onChange={(e) => changeIconPack(e.target.value as IconPackValue)}
          >
            {availableIconPacks.map((pack) => (
              <MenuItem key={pack} value={pack}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <PackSwatches pack={pack} />
                  <span>{snakeToTitleCase(pack)}</span>
                </Box>
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      )}
    </>
  );
}

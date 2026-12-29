import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  IconButton,
  InputAdornment,
  TextField,
  Tooltip,
} from '@mui/material';
import { IconAssociations } from 'material-icon-theme';
import { CSSProperties, useEffect, useRef, useState } from 'react';
import {
  effectiveBindingEntries,
  saveBindingChanges,
} from '@/lib/icon-binding-config';
import { getConfig, UserConfig } from '@/lib/user-config';
import { Domain } from '@/models';
import { InfoPopover } from '@/ui/shared/info-popover';
import { WithBindingProps } from '../../types/binding-control-props';
import { BindingControls } from './binding-input-controls';
import { IconPreview } from './icon-preview';

type IconBindingControlProps = {
  title: string;
  domain: Domain;
  iconList: string[];
  configName: keyof Pick<UserConfig, 'fileIconBindings' | 'folderIconBindings'>;
  placeholder: string;
  label: string;
  iconInfoText: string;
  bindings?: string[];
  bindingsLabel?: string;
};

export function IconBindingControls({
  title,
  domain,
  iconList,
  configName,
  placeholder,
  label,
  iconInfoText,
  bindings,
  bindingsLabel,
}: WithBindingProps<IconBindingControlProps>) {
  type IconBinding = {
    binding: string;
    iconName: string | null;
  };

  const [iconBindings, setIconBindings] = useState<IconBinding[]>([
    { binding: '', iconName: null },
  ]);

  const [error, setError] = useState('');
  const stopped = useRef(false);
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    getConfig(configName, domain.name, false).then((iconBinding) => {
      const bindings = effectiveBindingEntries(iconBinding ?? {}).map(
        ({ name, value }) => ({ binding: name, iconName: value })
      );
      setIconBindings(bindings);
    });
  }, []);

  const iconBindingStyle: CSSProperties = {
    width: '100%',
    display: 'grid',
    gridTemplateColumns: '1fr 1fr 2rem',
    alignItems: 'center',
    gap: '1rem',
    marginBottom: '1rem',
  };

  const controlStyling: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  };

  const transformIconBindings = (bindings: IconBinding[]): IconAssociations => {
    return bindings.reduce((acc, { binding: fileBinding, iconName }) => {
      if (iconName === null || !fileBinding) {
        return acc;
      }
      return {
        ...acc,
        [fileBinding]: iconName,
      };
    }, {});
  };

  const updateConfig = (bindings: IconBinding[]) => {
    setIconBindings(bindings);
    const before = transformIconBindings(iconBindings),
      after = transformIconBindings(bindings);
    queue.current = queue.current
      .then(async () => {
        if (!stopped.current)
          await saveBindingChanges(
            configName,
            domain.name,
            before,
            after,
            false
          );
      })
      .catch((reason) => {
        stopped.current = true;
        setError(
          reason instanceof Error
            ? reason.message
            : 'Could not save your changes. Reopen the editor to retry.'
        );
      });
  };

  const changeBinding = (index: number, value: string) => {
    updateConfig(
      iconBindings.map((row, i) =>
        i === index ? { ...row, binding: value } : row
      )
    );
  };

  const onChangeIconName = (index: number, value: string | null) => {
    updateConfig(
      iconBindings.map((row, i) =>
        i === index ? { ...row, iconName: value } : row
      )
    );
  };

  const addIconBinding = () => {
    setIconBindings([...iconBindings, { binding: '', iconName: null }]);
  };

  const removeBinding = (index: number) => {
    const newIconBindings = [...iconBindings];
    newIconBindings.splice(index, 1);
    setIconBindings(newIconBindings);
    updateConfig(newIconBindings);
  };

  if (error)
    return (
      <div>
        <h3>{title}</h3>
        <Alert severity='error'>{error}</Alert>
      </div>
    );

  return (
    <div>
      <h3>{title}</h3>
      <div style={controlStyling}>
        {iconBindings.map(({ binding, iconName }, index) => (
          <div key={index} style={iconBindingStyle}>
            <InfoPopover
              renderContent={() => (
                <BindingControls
                  binding={binding}
                  index={index}
                  placeholder={placeholder}
                  label={label}
                  changeBinding={changeBinding}
                  bindings={bindings}
                  bindingsLabel={bindingsLabel}
                />
              )}
              infoText={iconInfoText}
            />
            <Autocomplete
              value={iconName}
              onChange={(_, value) => {
                onChangeIconName(index, value);
              }}
              renderOption={(props, option) => {
                const { key, ...optionProps } = props;
                return (
                  <Box
                    key={key}
                    component='li'
                    sx={{ '& > img': { mr: 2, flexShrink: 0 } }}
                    {...optionProps}
                  >
                    <IconPreview configName={configName} iconName={option} />
                    {option}
                  </Box>
                );
              }}
              options={iconList}
              sx={{ width: '100%' }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  slotProps={{
                    ...params.slotProps,
                    input: {
                      ...params.slotProps.input,
                      startAdornment: (
                        <InputAdornment
                          position='start'
                          style={{ paddingLeft: '0.5rem' }}
                        >
                          <IconPreview
                            configName={configName}
                            iconName={iconName ?? undefined}
                          />
                        </InputAdornment>
                      ),
                    },
                  }}
                  label='Icon'
                />
              )}
            />
            <div>
              <Tooltip title='Remove binding'>
                <IconButton onClick={() => removeBinding(index)}>
                  <DeleteIcon />
                </IconButton>
              </Tooltip>
            </div>
          </div>
        ))}
      </div>
      <Button onClick={addIconBinding} startIcon={<AddIcon />}>
        Add new binding
      </Button>
    </div>
  );
}

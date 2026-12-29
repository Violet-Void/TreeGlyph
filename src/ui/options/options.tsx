import { StyledEngineProvider } from '@mui/material/styles';
import * as React from 'react';
import * as ReactDOM from 'react-dom/client';
import { readExplorerBinding } from '@/lib/explorer-binding';
import { ExplorerBindingEditor } from './components/explorer-binding-editor';
import Options from './components/main';

const target = readExplorerBinding(window.location.hash);

ReactDOM.createRoot(document.getElementById('options') as HTMLElement).render(
  <React.StrictMode>
    <StyledEngineProvider injectFirst>
      {target ? <ExplorerBindingEditor target={target} /> : <Options />}
    </StyledEngineProvider>
  </React.StrictMode>
);

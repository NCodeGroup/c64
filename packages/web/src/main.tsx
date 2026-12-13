// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The page's entry: MUI's own theme, in the system's fonts, around the app (ADR-0095).

import { CssBaseline, createTheme, ThemeProvider } from '@mui/material';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';

const theme = createTheme({ typography: { fontFamily: 'system-ui, sans-serif' } });

const root = document.getElementById('root');
if (root === null) {
  throw new Error('the page has no element with the id root');
}
createRoot(root).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <App />
    </ThemeProvider>
  </StrictMode>,
);

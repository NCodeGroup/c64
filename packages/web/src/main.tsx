// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The page's entry: NCode's theme and its two typefaces, from the NCodeGroup/brand release the page vendors, around the
// app (ADR-0095, item 3). `css/fonts.css` names the font files beside it, which the build bundles with the page.

import { CssBaseline, ThemeProvider } from '@mui/material';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../vendor/brand/css/fonts.css';
import { App } from './app/App.tsx';
import { createBrandTheme } from './app/theme.ts';

const theme = createBrandTheme();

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

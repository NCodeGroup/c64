// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The About page's entry: it says what the site is and under which licence, and links the repository at the commit
// the build was made from, `licenses.txt` and the bundled packages' licences, since the site conveys the program and
// so offers its source (ADR-1000), in NCode's theme and typefaces, as the emulator's page wears them (ADR-0095).

import { Container, CssBaseline, Link, Stack, ThemeProvider, Typography } from '@mui/material';
import { type ReactElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../vendor/brand/css/fonts.css';
import { sourceUrl } from './app/source.ts';
import { createBrandTheme } from './app/theme.ts';

/** The commit the build was made from, which Vite's `define` writes in (`SOURCE_COMMIT` in `vite.config.ts`). */
declare const __SOURCE_COMMIT__: string;

/** The notices and licence texts, and the bundled packages' licences, in the build's root (`vite.config.ts`). */
const LICENSES = '/licenses.txt';
const THIRD_PARTY_LICENSES = '/third-party-licenses.md';
/** The emulator's page. */
const EMULATOR = '/';

function About({ commit }: { readonly commit: string }): ReactElement {
  return (
    <Container sx={{ py: 3 }}>
      <Stack spacing={2}>
        <Typography variant="h4" component="h1">
          About NCode C64
        </Typography>
        <Typography>
          NCode C64 is a Commodore 64 emulator for the web, exact to the cycle. It is free software: you may share and
          change it under the terms of the GNU General Public License, version 3 or any later version.
        </Typography>
        <Typography>
          This site is built from commit <code id="commit">{commit}</code>, and{' '}
          <Link id="source" href={sourceUrl(commit)}>
            its source is the repository at that commit
          </Link>
          .
        </Typography>
        <Link id="licenses" href={LICENSES}>
          The notices and the licence texts
        </Link>
        <Link id="third-party-licenses" href={THIRD_PARTY_LICENSES}>
          The licences of the packages the page bundles
        </Link>
        <Link id="emulator" href={EMULATOR}>
          Back to the emulator
        </Link>
      </Stack>
    </Container>
  );
}

const theme = createBrandTheme();

const root = document.getElementById('root');
if (root === null) {
  throw new Error('the page has no element with the id root');
}
createRoot(root).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <About commit={__SOURCE_COMMIT__} />
    </ThemeProvider>
  </StrictMode>,
);

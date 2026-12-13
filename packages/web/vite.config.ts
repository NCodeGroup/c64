// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Vite's settings for the page (ADR-0095): the React plugin, module workers, a file of the bundled packages' licences,
// and the isolation headers of ADR-1004 on the dev and preview servers, which the mode `transfer` leaves out, so a
// preview there runs the page on the transfer path.

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** The headers that make the page cross-origin isolated and let an isolated host frame it (ADR-1004). */
export const ISOLATION_HEADERS: Readonly<Record<string, string>> = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

/** The mode whose dev and preview servers send no isolation header. */
export const TRANSFER_MODE = 'transfer';

/** The file, in the build's folder, that lists every bundled package with its licence. */
export const LICENSE_FILE = 'third-party-licenses.md';

export default defineConfig(({ mode }) => {
  const headers = mode === TRANSFER_MODE ? {} : { ...ISOLATION_HEADERS };
  return {
    plugins: [react()],
    worker: { format: 'es' },
    build: { license: { fileName: LICENSE_FILE } },
    server: { headers },
    preview: { headers },
  };
});

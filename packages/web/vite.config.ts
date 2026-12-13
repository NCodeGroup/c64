// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Vite's settings for the page (ADR-0095): the React plugin, module workers, a file of the bundled packages' licences,
// the licences of the brand's fonts beside the fonts, and the isolation headers of ADR-1004 on the dev and preview
// servers, which the mode `transfer` leaves out, so a preview there runs the page on the transfer path.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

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

/**
 * The licences of the two font families the page takes from NCodeGroup/brand, which the SIL Open Font License asks
 * every copy of a font to carry.
 */
export const FONT_LICENSES: readonly string[] = ['OFL-Instrument-Sans.txt', 'OFL-Martian-Mono.txt'];

/** Vite's `build.assetsDir`: the folder of the build that holds the fonts, and the font licences beside them. */
export const FONT_FOLDER = 'assets';

/** The name of the plugin that writes the font licences into the build. */
export const FONT_LICENSE_PLUGIN = 'ncode-c64:font-licenses';

/** The folder the brand's fonts and their licences are vendored to. */
const BRAND_FONTS = fileURLToPath(new URL('./vendor/brand/fonts/', import.meta.url));

/** A file the build writes as it is. */
export interface BuildAsset {
  readonly fileName: string;
  readonly source: Uint8Array;
}

/** Each font licence, read from the vendored brand files, with its path in the build. */
export async function fontLicenseAssets(): Promise<BuildAsset[]> {
  return Promise.all(
    FONT_LICENSES.map(async (name) => ({
      fileName: `${FONT_FOLDER}/${name}`,
      source: await readFile(`${BRAND_FONTS}${name}`),
    })),
  );
}

/** Writes the font licences into the build. */
function fontLicenses(): Plugin {
  return {
    name: FONT_LICENSE_PLUGIN,
    apply: 'build',
    async generateBundle() {
      for (const asset of await fontLicenseAssets()) {
        this.emitFile({ type: 'asset', ...asset });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const headers = mode === TRANSFER_MODE ? {} : { ...ISOLATION_HEADERS };
  return {
    plugins: [react(), fontLicenses()],
    worker: { format: 'es' },
    build: { assetsDir: FONT_FOLDER, license: { fileName: LICENSE_FILE } },
    server: { headers },
    preview: { headers },
  };
});

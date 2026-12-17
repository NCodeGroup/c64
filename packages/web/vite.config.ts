// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Vite's settings for the page (ADR-0095): the React plugin, module workers, a file of the bundled packages' licences,
// the licences of the brand's fonts beside the fonts, `licenses.txt` with NOTICE.md and the licence texts it names,
// the commit the build is made from, which the About page links (ADR-1000), a check that fails a build without the
// SID's WebAssembly module, which the page imports as an asset and the build carries byte for byte in `assets/`
// (docs/designs/sid.md), and the isolation headers of ADR-1004 on the dev and preview servers, which the mode
// `transfer` leaves out, so a preview there runs the page on the transfer path.

import { execFileSync } from 'node:child_process';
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

/** The repository's root, which the paths of the notices and of the licence texts start from. */
const REPOSITORY = fileURLToPath(new URL('../../', import.meta.url));

/** The file, in the build's folder, that holds the notices and the licence texts the site conveys (ADR-1000). */
export const LICENSES_FILE = 'licenses.txt';

/** The name of the plugin that writes `licenses.txt` into the build. */
export const LICENSES_PLUGIN = 'ncode-c64:licenses';

/** The notices `licenses.txt` starts with, from the repository's root. */
export const NOTICE_FILE = 'NOTICE.md';

/** The first line of NOTICE.md, which `licenses.txt` starts with and the site's check looks for. */
export const NOTICE_HEADING = '# Notices';

/** A licence text `licenses.txt` holds after the notices: its title, and its path from the repository's root. */
export interface LicenseText {
  readonly title: string;
  readonly path: string;
}

/** The folder, from the repository's root, of the licence texts of the wasi-sdk's libraries in the SID module. */
const SID_LIBRARY_LICENSES = 'packages/sid-wasm/vendor/wasi-sdk-licenses';

/**
 * The licence texts of the code the page conveys that no other file of the build carries: the project's own, the terms
 * of the brand's theme and stylesheet, which the build bundles, and those of the wasi-sdk's libraries that the SID
 * module links in, which NOTICE.md names. The bundled packages' texts are in `third-party-licenses.md`, the fonts'
 * beside the fonts, and the Open ROMs' beside the images.
 */
export const LICENSE_TEXTS: readonly LicenseText[] = [
  { title: 'NCode C64: the GNU General Public License, version 3', path: 'LICENSE.txt' },
  { title: "NCode Brand's copyright notice", path: 'packages/web/vendor/brand/COPYRIGHT.txt' },
  { title: 'NCode Brand: the Apache License, version 2.0', path: 'packages/web/vendor/brand/LICENSE.txt' },
  {
    title: 'musl, in the SID module: its copyright notice and the MIT License',
    path: `${SID_LIBRARY_LICENSES}/musl-COPYRIGHT`,
  },
  {
    title: 'cloudlibc, in the SID module: the BSD 2-Clause License',
    path: `${SID_LIBRARY_LICENSES}/cloudlibc-LICENSE`,
  },
  {
    title: 'libc++, in the SID module: the Apache License, version 2.0, with LLVM Exceptions',
    path: `${SID_LIBRARY_LICENSES}/libcxx-LICENSE.TXT`,
  },
  {
    title: 'libc++abi, in the SID module: the Apache License, version 2.0, with LLVM Exceptions',
    path: `${SID_LIBRARY_LICENSES}/libcxxabi-LICENSE.TXT`,
  },
];

/** The line above and below each licence text's title in `licenses.txt`. */
export const LICENSE_RULE = '='.repeat(80);

/** The pages the build writes, each from its HTML file: the emulator's at the root, and the About page in `about/`. */
export const PAGES: Readonly<Record<string, string>> = {
  main: fileURLToPath(new URL('./index.html', import.meta.url)),
  about: fileURLToPath(new URL('./about/index.html', import.meta.url)),
};

/** The name the page's code reads the build's commit by, which Vite's `define` replaces with the commit's SHA-1. */
export const SOURCE_COMMIT = '__SOURCE_COMMIT__';

/** The commit the checkout in `folder` is at, which the build is made from; throws where git cannot name it. */
export function sourceCommit(folder = REPOSITORY): string {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: folder, encoding: 'utf8', stdio: 'pipe' }).trim();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`the build cannot name the commit of ${folder}: ${message}`, { cause: error });
  }
}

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

/** The text of `licenses.txt`: NOTICE.md, then each licence text under its title and its path. */
export async function licensesText(): Promise<string> {
  const notices = await readFile(`${REPOSITORY}${NOTICE_FILE}`, 'utf8');
  const texts = await Promise.all(
    LICENSE_TEXTS.map(async ({ title, path }) => {
      const text = await readFile(`${REPOSITORY}${path}`, 'utf8');
      return `${LICENSE_RULE}\n${title} (${path})\n${LICENSE_RULE}\n\n${text}`;
    }),
  );
  return [notices, ...texts].join('\n');
}

/** Writes `licenses.txt` into the build. */
function licenses(): Plugin {
  return {
    name: LICENSES_PLUGIN,
    apply: 'build',
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: LICENSES_FILE, source: await licensesText() });
    },
  };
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

/** The SID's WebAssembly module, which `tools/build-sid.mjs` builds and the page imports as an asset. */
export const SID_MODULE_FILE = fileURLToPath(new URL('../sid-wasm/dist/sid.wasm', import.meta.url));

/** The command that builds the SID module, which a build without the module names. */
export const SID_BUILD_COMMAND = 'node tools/build-sid.mjs';

/** The name of the plugin that fails a build without the SID module. */
export const SID_MODULE_PLUGIN = 'ncode-c64:sid-module';

/** Fails a build before it starts where the SID module at `file` cannot be read, naming the command that builds it. */
export function sidModule(file = SID_MODULE_FILE): Plugin {
  return {
    name: SID_MODULE_PLUGIN,
    apply: 'build',
    async buildStart() {
      try {
        await readFile(file);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(
          `the page's build needs the SID module ${file}, which cannot be read: ${message}; ` +
            `run node tools/fetch-toolchains.mjs, then ${SID_BUILD_COMMAND}`,
          { cause: error },
        );
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const headers = mode === TRANSFER_MODE ? {} : { ...ISOLATION_HEADERS };
  return {
    plugins: [react(), fontLicenses(), licenses(), sidModule()],
    define: { [SOURCE_COMMIT]: JSON.stringify(sourceCommit()) },
    worker: { format: 'es' },
    build: { assetsDir: FONT_FOLDER, license: { fileName: LICENSE_FILE }, rolldownOptions: { input: { ...PAGES } } },
    server: { headers },
    preview: { headers },
  };
});

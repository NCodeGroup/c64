// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type ConfigEnv, type PluginOption, type UserConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import config, {
  FONT_FOLDER,
  FONT_LICENSE_PLUGIN,
  FONT_LICENSES,
  fontLicenseAssets,
  ISOLATION_HEADERS,
  LICENSE_FILE,
  LICENSE_RULE,
  LICENSE_TEXTS,
  LICENSES_PLUGIN,
  licensesText,
  NOTICE_FILE,
  NOTICE_HEADING,
  SID_BUILD_COMMAND,
  SID_MODULE_FILE,
  SID_MODULE_PLUGIN,
  SOURCE_COMMIT,
  sidModule,
  sourceCommit,
  TRANSFER_MODE,
} from '../../packages/web/vite.config.ts';
import { SID_WASM } from '../sid/sid-module.ts';

/** The prefix of the names of the plugins `@vitejs/plugin-react` adds. */
const REACT_PLUGIN = 'vite:react';
/** The folder the page vendors the brand's fonts and their licences to. */
const BRAND_FONTS = '../../packages/web/vendor/brand/fonts/';
/** The repository's root, from this folder. */
const REPOSITORY = '../../';
/**
 * Room for each test of the config, which starts git to name the build's commit whenever `config` runs, while a full
 * run loads the machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const GIT_TIMEOUT = 30_000;
/** The page of a build that has nothing but the SID module's check. */
const EMPTY_PAGE = '<!doctype html><title>page</title>';
/** The page's `package.json`, from this folder. */
const WEB_MANIFEST = '../../packages/web/package.json';
/** The folder, from the repository's root, of the licence texts of the wasi-sdk's libraries in the SID module. */
const SID_LIBRARY_LICENSES = 'packages/sid-wasm/vendor/wasi-sdk-licenses/';
/** The SHA-256 of each licence text in that folder, as wasi-libc and LLVM hold it at the commits NOTICE.md names. */
const SID_LIBRARY_LICENSE_HASHES: Readonly<Record<string, string>> = {
  'musl-COPYRIGHT': 'b870108ec5e7790e9f9919064f1b9421d62d5f9b0e6c230c6adf7ea2da62e97b',
  'cloudlibc-LICENSE': 'c8b789cf5a746611e6300a0cc7750dbf92b61912a709d04e639245f7290656d0',
  'libcxx-LICENSE.TXT': '539dd7aed86e8a4f12cbdd0e6c50c189c7d74847e4fecc64ce2c6ee3a01da38b',
  'libcxxabi-LICENSE.TXT': 'e2b35be49f7284a45b7baca8fc7b3ab7440e7902392b2528a457816b5bb2a15c',
};

function resolve(mode: string, command: ConfigEnv['command'] = 'serve'): UserConfig {
  return config({ mode, command, isSsrBuild: false, isPreview: false }) as UserConfig;
}

function pluginNames(option: PluginOption): string[] {
  if (Array.isArray(option)) {
    return option.flatMap(pluginNames);
  }
  if (typeof option === 'object' && option !== null && 'name' in option) {
    return [option.name];
  }
  return [];
}

/** The `vite` that the `package.json` at `file`, a path from this folder, pins among its dev dependencies. */
async function vitePin(file: string): Promise<string> {
  const manifest = JSON.parse(await readFile(new URL(file, import.meta.url), 'utf8')) as {
    devDependencies?: Record<string, string>;
  };
  const pin = manifest.devDependencies?.vite;
  if (pin === undefined) {
    throw new Error(`${file} pins no vite`);
  }
  return pin;
}

describe("the page's Vite config", { timeout: GIT_TIMEOUT }, () => {
  it('sends the isolation headers from the dev server', () => {
    expect(resolve('development').server?.headers).toEqual(ISOLATION_HEADERS);
  });

  it('sends the isolation headers from the preview server', () => {
    expect(resolve('production').preview?.headers).toEqual(ISOLATION_HEADERS);
  });

  it('sends no isolation header from the dev server in the transfer mode', () => {
    expect(resolve(TRANSFER_MODE).server?.headers).toEqual({});
  });

  it('sends no isolation header from the preview server in the transfer mode', () => {
    expect(resolve(TRANSFER_MODE).preview?.headers).toEqual({});
  });

  it('sends the three headers of ADR-1004', () => {
    expect(ISOLATION_HEADERS).toEqual({
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
  });

  it('builds the Worker as a module', () => {
    expect(resolve('production', 'build').worker?.format).toBe('es');
  });

  it('writes the licences of the bundled packages to their file', () => {
    expect(resolve('production', 'build').build?.license).toEqual({ fileName: LICENSE_FILE });
  });

  it('writes the assets, the fonts among them, to the folder of the font licences', () => {
    expect(resolve('production', 'build').build?.assetsDir).toBe(FONT_FOLDER);
  });

  it('writes the font licences in a build', () => {
    expect(pluginNames(resolve('production', 'build').plugins ?? [])).toContain(FONT_LICENSE_PLUGIN);
  });

  it('puts the licence of each brand font beside the fonts', async () => {
    expect((await fontLicenseAssets()).map((asset) => asset.fileName)).toEqual(
      FONT_LICENSES.map((name) => `${FONT_FOLDER}/${name}`),
    );
  });

  it('ships each font licence as the brand vendors it', async () => {
    const vendored = await Promise.all(
      FONT_LICENSES.map((name) => readFile(new URL(`${BRAND_FONTS}${name}`, import.meta.url))),
    );
    expect((await fontLicenseAssets()).map((asset) => Buffer.from(asset.source))).toEqual(vendored);
  });

  it('writes licenses.txt in a build', () => {
    expect(pluginNames(resolve('production', 'build').plugins ?? [])).toContain(LICENSES_PLUGIN);
  });

  it('starts licenses.txt with NOTICE.md', async () => {
    const notices = await readFile(new URL(`${REPOSITORY}${NOTICE_FILE}`, import.meta.url), 'utf8');
    expect((await licensesText()).startsWith(notices)).toBe(true);
  });

  it('gives the heading NOTICE.md starts with', async () => {
    const notices = await readFile(new URL(`${REPOSITORY}${NOTICE_FILE}`, import.meta.url), 'utf8');
    expect(notices.split('\n')[0]).toBe(NOTICE_HEADING);
  });

  it("puts the project's licence, the brand's terms and the SID module's library licences in licenses.txt", () => {
    expect(LICENSE_TEXTS.map((text) => text.path)).toEqual([
      'LICENSE.txt',
      'packages/web/vendor/brand/COPYRIGHT.txt',
      'packages/web/vendor/brand/LICENSE.txt',
      'packages/sid-wasm/vendor/wasi-sdk-licenses/musl-COPYRIGHT',
      'packages/sid-wasm/vendor/wasi-sdk-licenses/cloudlibc-LICENSE',
      'packages/sid-wasm/vendor/wasi-sdk-licenses/libcxx-LICENSE.TXT',
      'packages/sid-wasm/vendor/wasi-sdk-licenses/libcxxabi-LICENSE.TXT',
    ]);
  });

  it.each(Object.entries(SID_LIBRARY_LICENSE_HASHES))(
    'keeps %s as its upstream commit holds it',
    async (name, hash) => {
      const text = await readFile(new URL(`${REPOSITORY}${SID_LIBRARY_LICENSES}${name}`, import.meta.url));
      expect(createHash('sha256').update(text).digest('hex')).toBe(hash);
    },
  );

  it.each(LICENSE_TEXTS)('holds $path in licenses.txt under its title', async ({ title, path }) => {
    const text = await readFile(new URL(`${REPOSITORY}${path}`, import.meta.url), 'utf8');
    expect(await licensesText()).toContain(`${LICENSE_RULE}\n${title} (${path})\n${LICENSE_RULE}\n\n${text}`);
  });

  it('names the commit the checkout is at', () => {
    const root = fileURLToPath(new URL(REPOSITORY, import.meta.url));
    expect(sourceCommit()).toBe(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim());
  });

  it('refuses to name a commit where the folder is no checkout', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'c64-no-checkout-'));
    try {
      expect(() => sourceCommit(folder)).toThrow(`the build cannot name the commit of ${folder}`);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it('keeps the failure of git as the cause of the refusal', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'c64-no-checkout-'));
    try {
      let refusal: unknown;
      try {
        sourceCommit(folder);
      } catch (error) {
        refusal = error;
      }
      expect((refusal as Error).cause).toBeInstanceOf(Error);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it('gives the page the commit the build is made from', () => {
    expect(resolve('production', 'build').define).toEqual({ [SOURCE_COMMIT]: JSON.stringify(sourceCommit()) });
  });

  it('checks for the SID module in a build', () => {
    expect(pluginNames(resolve('production', 'build').plugins ?? [])).toContain(SID_MODULE_PLUGIN);
  });

  it('checks for the module tools/build-sid.mjs writes', () => {
    expect(SID_MODULE_FILE).toBe(SID_WASM);
  });

  it('fails a build without the SID module, naming the command that builds it', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'c64-no-sid-'));
    try {
      await writeFile(join(folder, 'index.html'), EMPTY_PAGE);
      const built = build({
        root: folder,
        configFile: false,
        logLevel: 'silent',
        plugins: [sidModule(join(folder, 'sid.wasm'))],
        build: { write: false },
      });
      await expect(built).rejects.toThrow(`run node tools/fetch-toolchains.mjs, then ${SID_BUILD_COMMAND}`);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it('compiles React', () => {
    expect(
      pluginNames(resolve('production', 'build').plugins ?? []).some((name) => name.startsWith(REACT_PLUGIN)),
    ).toBe(true);
  });
});

describe("the page's package", () => {
  it('depends on the package of the SID module, which pnpm builds before the page', async () => {
    const manifest = JSON.parse(await readFile(new URL(WEB_MANIFEST, import.meta.url), 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    expect(manifest.dependencies?.['@ncode-c64/sid-wasm']).toBe('workspace:*');
  });
});

describe('the Vite pins', () => {
  it('pins the same Vite for the page and for the tests that build it', async () => {
    expect(await vitePin('../../package.json')).toBe(await vitePin('../../packages/web/package.json'));
  });
});

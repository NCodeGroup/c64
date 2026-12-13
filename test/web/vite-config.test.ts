// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFile } from 'node:fs/promises';
import type { ConfigEnv, PluginOption, UserConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import config, { ISOLATION_HEADERS, LICENSE_FILE, TRANSFER_MODE } from '../../packages/web/vite.config.ts';

/** The prefix of the names of the plugins `@vitejs/plugin-react` adds. */
const REACT_PLUGIN = 'vite:react';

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

describe("the page's Vite config", () => {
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

  it('compiles React', () => {
    expect(
      pluginNames(resolve('production', 'build').plugins ?? []).some((name) => name.startsWith(REACT_PLUGIN)),
    ).toBe(true);
  });
});

describe('the Vite pins', () => {
  it('pins the same Vite for the page and for the tests that build it', async () => {
    expect(await vitePin('../../package.json')).toBe(await vitePin('../../packages/web/package.json'));
  });
});

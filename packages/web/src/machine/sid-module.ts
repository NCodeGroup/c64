// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The SID's WebAssembly module as the page loads it: fetched from the URL of the asset the page's build carries and
// compiled, so that `init` carries it to the Worker, where the core reads no URL and calls no browser API
// (docs/designs/emulator-design.md, section 5, and docs/designs/sid.md, section 1).

/** Fetches a URL: `fetch` in a browser. */
export type FetchUrl = (url: string) => Promise<Response>;

/** Compiles a WebAssembly module's bytes: `WebAssembly.compile` in a browser. */
export type CompileModule = (bytes: ArrayBuffer) => Promise<unknown>;

function errorText(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

/**
 * The SID module at `url`, compiled. Throws, naming the URL, where the fetch fails or answers a status outside 200 to
 * 299; a module that does not compile throws the compiler's error.
 */
export async function loadSidModule(url: string, fetchUrl: FetchUrl, compile: CompileModule): Promise<unknown> {
  const response = await fetchUrl(url).catch((failure: unknown) => {
    throw new Error(`the SID module ${url} cannot be fetched: ${errorText(failure)}`, { cause: failure });
  });
  if (!response.ok) {
    throw new Error(`the SID module ${url} cannot be fetched: HTTP ${response.status}`);
  }
  return compile(await response.arrayBuffer());
}

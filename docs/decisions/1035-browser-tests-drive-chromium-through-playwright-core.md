# 1035. Browser tests drive Chromium through playwright-core

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Marcin Polewski

## Context

The presenter draws through WebGL2 on a canvas
([ADR-1006](1006-the-core-outputs-palette-indexes-and-webgl2-draws-them.md)), which Node lacks. `pnpm run test` is
Vitest in Node with Vite's module runner off (`vitest.config.ts`), and the web package has no bundler or dev server
yet. CI's `ubuntu-latest` has no GPU, so SwiftShader renders WebGL2 in software. A Claude Code cloud session has a
headless shell of another revision under `/opt/pw-browsers`.

## Decision

A browser test is a Vitest test in Node that starts Chromium through `playwright-core`, pinned exactly in the root
`package.json`, and serves the page it opens from the repository's own files.

1. **Serving:** `test/web/browser.ts` serves the page at the origin `https://c64.test` by routing each request in the
   browser. It strips the types of a `.ts` file with `stripTypeScriptTypes` and sends a `.html` file as it is. It
   serves nothing outside the repository. Isolation headers give the page `SharedArrayBuffer`, an import map names the
   modules, and no port opens and no request leaves the browser.
2. **The browser:** Chromium runs headless with `--use-angle=swiftshader --enable-unsafe-swiftshader`. It is
   playwright-core's own download unless `C64_CHROMIUM` names another.
3. **A missing browser:** the test skips with the reason, or fails where `CI` is `true`, as a test that needs fetched
   data does.
4. **CI:** `pnpm exec playwright-core install --with-deps --only-shell chromium` runs before the tests.
5. **What is compared:** values are read back in the page in the task that draws, and compared in Node with values
   computed from the lookups and the code under test.

## Options considered

- **Vitest's browser mode.** Rejected: it needs Vite's dev server and module runner, which are off here, plus a second
  configuration and a provider package.
- **`@playwright/test`.** Rejected: it is a second runner whose reports and coverage the gate does not see.
- **`gl` for Node.** Rejected: it offers WebGL 1, not WebGL2.
- **A local HTTP server.** Rejected: it needs a port and a process.
- **playwright-core from Vitest in Node (chosen).**

## Consequences

- Browser tests are slower, so each checks only what a browser can.
- CI downloads Chromium each run; a cache is a change of its own.
- Dependabot updates `playwright-core`, and a machine with another revision runs
  `pnpm exec playwright-core install --only-shell chromium` or sets `C64_CHROMIUM`.
- Unbundled serving does not prove the page's build, which the page's story owns.

## References

- `test/web/browser.ts`, `test/web/presenter.html` and `test/web/presenter-browser.test.ts`.
- [ADR-1006](1006-the-core-outputs-palette-indexes-and-webgl2-draws-them.md): The core outputs palette indexes, and
  WebGL2 draws them.

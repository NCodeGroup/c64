# Architecture

[//]: # "Maintainers: describe the components, as a diagram and a table (Component, Role), and the rules the design
keeps."

How NCode C64 is built. [assurance-case.md](assurance-case.md) explains why the design meets its security
requirements.

## Components

A pnpm workspace. [The design](designs/emulator-design.md) describes what each part is built to hold.

| Component | Role |
| --- | --- |
| `packages/core` | The emulator, in TypeScript with no DOM. It exports its version. |
| `packages/sid-wasm` | The SID's package. It holds a manifest. |
| `packages/web` | The page's package, a React app in MUI that Vite builds from `index.html`: the first page, in `src/app/`, which starts the Worker, takes the ROM images and a `.prg` the user picks for the session and plays it, shows the status block in its performance panel and wears NCode's theme in its two typefaces, which `src/app/theme.ts` builds from the files `vendor/brand/` holds from an NCodeGroup/brand release, as `vendor/brand/brand.lock.json` pins them; in `src/machine/`, the page's side of the Worker protocol, the check for WebAssembly and shared memory, the pause while the page is hidden and the names of the status words; in `src/presenter/`, the WebGL2 presenter, which draws the machine's frames on a canvas, and the sources it takes them from on either path; and, in `src/lookups/`, the palettes and the pixel aspect ratios. |
| `packages/embed` | The embedding client's package. Its entry module is empty. |
| `docs/lookups/` | Data tables with their sources: opcodes, the keyboard, VICE's screenshot borders, ROM checksums, cartridge types and file formats. A table a package reads at run time lives in that package's `src/lookups/`, as [the lookups' README](lookups/README.md) says. |
| `test/` | The tests: `test/lookups/` checks each table, `test/core/` the core. |

## Design Rules

- Decisions the design rests on are recorded in [decisions/](decisions/README.md).

## Build and Release

CI runs the project's commands on every pull request
(`.github/workflows/ci.yml`). Releases are tagged when `AGENTS.md`'s Landing section sets `release: tag`, and published too with
`tag+release`, as
[ADR-0016](decisions/project-template/0016-releases-are-tagged-and-published-when-their-pull-request-merges.md)
records.

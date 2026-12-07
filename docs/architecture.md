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
| `packages/web` | The page's package. Its entry module is empty. |
| `packages/embed` | The embedding client's package. Its entry module is empty. |
| `docs/lookups/` | Data tables with their sources: opcodes, VIC-II cycles, the keyboard, palettes, ROM checksums, cartridge types and file formats. |
| `test/` | The tests: `test/lookups/` checks each table, `test/core/` the core. |

## Design Rules

- Decisions the design rests on are recorded in [decisions/](decisions/README.md).

## Build and Release

CI runs the project's commands on every pull request
(`.github/workflows/ci.yml`). Releases are tagged when `AGENTS.md`'s Landing section sets `release: tag`, and published too with
`tag+release`, as
[ADR-0016](decisions/project-template/0016-releases-are-tagged-and-published-when-their-pull-request-merges.md)
records.

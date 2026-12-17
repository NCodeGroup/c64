### Added

- `node tools/build-sid.mjs`, which `pnpm run build` runs, compiles the unmodified libresidfp and the project's C wrapper with the pinned wasi-sdk into `packages/sid-wasm/dist/sid.wasm`, one module with no imports and a fixed memory of 384 pages; it holds up to three SIDs, takes register writes from a log stamped by the cycle and gives interleaved stereo `Float32` frames at the host's sample rate, and CI builds it and runs its tests ([#298](https://github.com/NCodeGroup/c64/issues/298)).
- `docs/designs/sid.md` is the SID's design: the wrapper's API, the write log, the cycle an access clocks the engine to, the resampler, the fixed memory and a snapshot's `SID ` and `SIDW` blocks ([#298](https://github.com/NCodeGroup/c64/issues/298), [ADR-1043](docs/decisions/1043-a-snapshot-keeps-the-sid-modules-saved-state-not-its-memory.md)).
- `NOTICE.md` lists the licences of the wasi-sdk libraries linked into the SID module ([#298](https://github.com/NCodeGroup/c64/issues/298)).

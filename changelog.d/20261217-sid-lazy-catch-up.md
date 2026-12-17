### Added

- The core plays the SID through the SID module without calling it each cycle: a machine that `attachSid` gave the module's exports logs each CPU write to `$D400-$D7FF` with its cycle and runs the engine once per audio block, before a CPU read of a SID register and when the log is full, stops its run with `STOP_AUDIO` at each block, and gives the stereo frames through `takeAudio`; a machine without the module has no SID: its `$D400-$D7FF` are open addresses and `takeAudio` gives no frame ([#299](https://github.com/NCodeGroup/c64/issues/299)).
- The `SID ` and `SIDW` state blocks have their layout in `packages/core/src/state/layout.ts`, as section 7 of `docs/designs/sid.md` gives it ([#299](https://github.com/NCodeGroup/c64/issues/299)).

# 1007. Each chip keeps its state in one block, at offsets from one layout file

- **Status:** Accepted (amended by 1043)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

Snapshots, timeline rewind, reset and the oracle's comparisons all need the whole state of the machine, exactly and
cheaply. State spread over object fields has to be listed by hand for each of them, and a field left out is a bug that
shows only after a rewind. The hot path also wants its state in typed arrays or numeric fields that never change
shape.

## Decision

1. **One `ArrayBuffer` per chip,** private to the Worker, with typed-array views over it. Every offset is a plain
   exported numeric constant in one file, `packages/core/src/state/layout.ts`.
2. **A block starts with a 16-byte header:** a FourCC, a layout version and its byte length. Fields follow in
   descending alignment. The blocks are listed in [the design](../designs/emulator-design.md), section 4.5.
3. **Hot scalars may live in numeric fields,** such as the CPU's registers. A chip that does so implements `flush()`
   and `adopt()`, which copy the fields into and out of its block at a cycle boundary. Nothing else about a chip is
   state.
4. **A snapshot is the blocks copied whole,** behind a header with a format version, the machine's configuration and
   the hashes of the ROMs and the SID module. Rewind is a ring of snapshots; a power-on adopts each block's reset
   image. The SID engine's state is a copy of its module's linear memory.
5. **Versions are checked, never migrated,** while the project is pre-release
   ([ADR-0015](project-template/0015-a-pre-release-project-describes-the-product-as-it-is.md)): `load` refuses a
   snapshot whose format version, any block's layout version, or the SID module's hash differs, and says which.
6. **A change to a block's layout raises its version** in the same change.

## Options considered

- **Objects with a `serialize` method per chip.** Rejected: every field is listed twice, and the list rots.
- **One buffer for the whole machine.** Rejected: a chip's views would depend on every other chip's size, and a
  layout change in one chip would move all the rest.
- **State in shared memory.** Rejected: the hot path would read and write a `SharedArrayBuffer` in every cycle for a
  debugging view the status block and a snapshot message already give.
- **One block per chip (chosen).**

## Consequences

- E1 sketches every block's size and builds the clock's and the CPU's; each chip's design document fixes its fields.
- A ROM is never in a snapshot, so a snapshot holds nothing of Commodore's.
- A snapshot from another build of the SID module does not load. The first stable release decides what compatibility
  snapshots get from then on.
- A wrong smell: chip state in a closure, a `Map`, or a field that `flush()` does not write.

## References

- [The original brief](../designs/emulator-prompt.md), decision 8.
- [ADR-1001](1001-the-core-is-typescript-and-the-sid-is-cpp-compiled-to-webassembly.md): The core is TypeScript, and the
  SID is C++ compiled to WebAssembly.

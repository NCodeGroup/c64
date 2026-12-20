# 1047. The page holds a key until the machine has run two whole frames with it

- **Status:** Accepted
- **Date:** 2026-12-18
- **Deciders:** Marcin Polewski

## Context

The Worker latches the input block at the start of every run slice, and a program reads a key by scanning the keyboard
matrix, so the page keeps a key in the block long enough for a scan to read it, also a tap shorter than a frame (section
4.3 of [the design](../designs/emulator-design.md)). A hold the page measures by its own clock works only while the
Worker runs a slice that often: after a longer stall the Worker latches the block only once the page has let the key go,
and the machine never sees the tap. The page cannot tell from its clock what the machine has run; the Worker can.

## Decision

1. **Each input block has a sequence number:** the even value its write leaves in `I_SEQ`, `INPUT_SEQ_STEP` more than
   that of the block before it, wrapping as a 32-bit integer. On the shared path of
   [ADR-1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md) the sequence lock of
   the input block gives that number. On its transfer path the page counts the same number and sends it as word 0 of
   `input`.
2. **The Worker names the block the machine has held in the status word `S_INPUT_HELD`.** It keeps the number of the
   block it latched last, also where the block's words are those the machine has already, and at the end of each whole
   frame it writes the number it kept `INPUT_HOLD_FRAMES`, 2, frame ends before. On the transfer path it posts `status`
   at once at a frame end that changes the word.
3. **The page keeps a key that goes up in the block** until `S_INPUT_HELD` has reached the number of the block that held
   the key first, by the sign of the two numbers' 32-bit difference, and reads the word again every `KEY_POLL_MS` while
   a key waits. It holds no key by a time of its own clock.

## Options considered

- **A longer hold by the page's clock.** Rejected: every time is shorter than some stall, and a longer one turns each
  tap into a long press.
- **A status word for the block latched last, or a count of latches.** Rejected: the page would count the two frames by
  `S_FRAME`, which reaches it ten times a second on the transfer path, and a count does not say which block was latched.

## Consequences

- The machine reads a tap however long the Worker runs no slice; keys tapped one after another during one stall reach it
  together, as keys held at once.
- While the machine does not run, no frame ends, so a key that went up stays down until the machine has run two whole
  frames again.
- Word 0 of `input` and status word 50 take a meaning. The page and the Worker ship in one build, so
  `CTL_LAYOUT_VERSION` and the protocol version stay as they are.

## References

- [ADR-1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md): The emulator runs in a
  Worker over shared memory, with a transfer fallback.

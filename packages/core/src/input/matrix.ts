// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The C64's keyboard matrix as a network of switches between CIA 1's eight port A lines and eight port B lines. There
// are no diodes, so three keys at the corners of a rectangle join the fourth (`docs/references/c64-keyboard-matrix.md`,
// "Ghosting"). The solver follows closed switches from line to line until it reaches no new line, as VICE's does ("The
// two emulators' ports" there). solvePorts() adds VICE's two exceptions for port B's outputs at 1 ("Both ports as
// outputs" there). It is this project's own code and nothing is ported.

export const MATRIX_LINES = 8; // eight port A lines and eight port B lines
export const LINE_MASK = 0xff; // one port's eight lines
export const ROWS_PER_WORD = 4; // I_KEYS_LO holds PA0 to PA3, I_KEYS_HI PA4 to PA7
export const ROW_BITS = 8; // the keys of one port A line are one byte of its word
export const PORT_B_SHIFT = 8; // solveMatrix() returns port B's low lines above port A's

/**
 * Splits the two key words into the keys of each port A line: `rows[pa]` has bit `pb` set when the key at `pa`, `pb`
 * is down.
 */
export function matrixRows(keysLo: number, keysHi: number, rows: Uint8Array): void {
  for (let pa = 0; pa < MATRIX_LINES; pa++) {
    const word = pa < ROWS_PER_WORD ? keysLo : keysHi;
    rows[pa] = (word >>> ((pa % ROWS_PER_WORD) * ROW_BITS)) & LINE_MASK;
  }
}

/**
 * The lines that read low: port A's in bits 0 to 7 and port B's in bits 8 to 15. `lowA` and `lowB` are the lines
 * driven low; every line a closed switch joins to a low line, transitively, reads low too.
 */
export function solveMatrix(rows: Uint8Array, lowA: number, lowB: number): number {
  let a = lowA & LINE_MASK;
  let b = lowB & LINE_MASK;
  for (;;) {
    let nextB = b;
    for (let pa = 0; pa < MATRIX_LINES; pa++) if (a & (1 << pa)) nextB |= rows[pa]!;
    let nextA = a;
    for (let pa = 0; pa < MATRIX_LINES; pa++) if (rows[pa]! & nextB) nextA |= 1 << pa;
    if (nextA === a && nextB === b) return a | (b << PORT_B_SHIFT);
    a = nextA;
    b = nextB;
  }
}

/**
 * The lines that read low when port B may have outputs at 1, port A's in bits 0 to 7 and port B's in bits 8 to 15, as
 * VICE models CIA 1 (`docs/references/c64-keyboard-matrix.md`, "Both ports as outputs"). `lowA` and `lowB` are the
 * lines driven low, `outLowA` port A's outputs at 0, `outHighB` port B's outputs at 1, and `lockA` the port A lines
 * that pull port B's outputs at 1 low on their own (SHIFT LOCK's, while it is held). A port B output at 1 reads low
 * only when a port A output at 0 reaches it and that line is in `lockA` or reaches a second port A output at 0; that
 * line then pulls low every output at 1 it reaches. A low port B line that reaches an output at 1 pulls port A low on
 * its own keys only, without their ghosts. With no output at 1 on port B this is `solveMatrix(rows, lowA, lowB)`.
 */
export function solvePorts(
  rows: Uint8Array,
  lowA: number,
  lowB: number,
  outLowA: number,
  outHighB: number,
  lockA: number,
): number {
  let a = 0;
  let b = 0;
  let forced = 0;
  for (let pa = 0; pa < MATRIX_LINES; pa++) {
    const line = 1 << pa;
    if (!(lowA & line)) continue;
    const reach = solveMatrix(rows, line, 0);
    const reachB = reach >>> PORT_B_SHIFT;
    a |= reach & LINE_MASK;
    b |= reachB;
    const joined = reach & outLowA;
    if (outLowA & line && reachB & outHighB && (lockA & line || joined & (joined - 1))) forced |= reachB;
  }
  for (let pb = 0; pb < MATRIX_LINES; pb++) {
    const line = 1 << pb;
    if (!(lowB & line)) continue;
    const reach = solveMatrix(rows, 0, line);
    const reachB = reach >>> PORT_B_SHIFT;
    b |= reachB;
    a |= reachB & outHighB ? keysOn(rows, pb) : reach & LINE_MASK;
  }
  return a | ((b & ~(outHighB & ~forced) & LINE_MASK) << PORT_B_SHIFT);
}

/** The port A lines whose key on port B line `pb` is down. */
function keysOn(rows: Uint8Array, pb: number): number {
  let a = 0;
  for (let pa = 0; pa < MATRIX_LINES; pa++) if (rows[pa]! & (1 << pb)) a |= 1 << pa;
  return a;
}

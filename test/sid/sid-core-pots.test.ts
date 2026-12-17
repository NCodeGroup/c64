// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { INPUT_POT1, INPUT_POT2, Input, POT_PLUGGED } from '../../packages/core/src/input/input.ts';
import { SID_POTX, SID_POTY } from '../../packages/core/src/sid/engine.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import { INP_FOURCC, INP_SIZE, INP_VERSION } from '../../packages/core/src/state/layout.ts';
import { createSidRig, type SidRig } from './sid-rig.ts';

// CIA 1's port A with PA7 at 0 and PA6 at 1: control port 1's paddle lines are on SID 0.
const PORT1_SELECTED = 0x7f;

/** The rig's SIDs wired to control port 1, whose word gives POTX $12 and POTY $34, and its calls so far forgotten. */
function wiredRig(): SidRig {
  const rig = createSidRig();
  const input = new Input(createBlock(INP_FOURCC, INP_VERSION, INP_SIZE), rig.clock);
  input.words[INPUT_POT1] = POT_PLUGGED | 0x3412;
  input.words[INPUT_POT2] = POT_PLUGGED | 0x7856;
  rig.sid.attachPots({ pa: PORT1_SELECTED }, input);
  rig.engine.calls.length = 0;
  return rig;
}

describe("the SIDs' paddle lines", () => {
  it('gives SID 0 the counts of the selected port before a read of POTX', () => {
    const rig = wiredRig();
    rig.sid.read(0, SID_POTX);
    expect(rig.engine.calls).toEqual([['sid_set_paddles', 0, 0x12, 0x34]]);
    expect(rig.engine.reads).toEqual([[0, SID_POTX]]);
  });

  it('gives SID 0 the counts of the selected port before a read of POTY', () => {
    const rig = wiredRig();
    rig.sid.read(0, SID_POTY);
    expect(rig.engine.calls).toEqual([['sid_set_paddles', 0, 0x12, 0x34]]);
  });

  it('gives the engine no counts before a read of another register', () => {
    const rig = wiredRig();
    rig.sid.read(0, 0x1b);
    expect(rig.engine.calls).toEqual([]);
  });

  it('gives the engine no counts before a read of POTX of SID 1', () => {
    const rig = wiredRig();
    rig.sid.read(1, SID_POTX);
    expect(rig.engine.calls).toEqual([]);
  });

  it('gives the engine no counts where no control port is wired', () => {
    const rig = createSidRig();
    rig.engine.calls.length = 0;
    rig.sid.read(0, SID_POTX);
    expect(rig.engine.calls).toEqual([]);
  });
});

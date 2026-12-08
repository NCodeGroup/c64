// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { cpuModel } from '../../tools/cpu-model.mjs';

const ARM_CPUINFO =
  'processor\t: 0\nBogoMIPS\t: 2000.00\nCPU implementer\t: 0x41\nCPU architecture: 8\nCPU variant\t: 0x0\nCPU part\t: 0xD4F\n';

describe('cpuModel', () => {
  it('returns the model Node reports', () => {
    expect(cpuModel('Intel(R) Xeon(R) 6975P-C', undefined)).toBe('Intel(R) Xeon(R) 6975P-C');
  });

  it.each([['unknown'], [undefined], ['']])('names an arm core from /proc/cpuinfo for the model %j', (osModel) => {
    expect(cpuModel(osModel, ARM_CPUINFO)).toBe('arm implementer 0x41 part 0xd4f');
  });

  it.each([
    ['no /proc/cpuinfo', 'unknown', undefined],
    ['an empty model and no /proc/cpuinfo', '', undefined],
    ['an implementer but no part', 'unknown', 'processor\t: 0\nCPU implementer\t: 0x41\n'],
  ])('returns null for %s', (_name, osModel, cpuinfo) => {
    expect(cpuModel(osModel, cpuinfo)).toBeNull();
  });
});

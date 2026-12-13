// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The ROM manager's warnings about a profile (docs/designs/emulator-design.md, section 9): a KERNAL without a BASIC,
// an image that matches no known dump, and a slot that holds a known dump of another kind. A warning never blocks an
// image: the machine runs on what the profile holds.

import type { RomKind } from '../lookups/roms.ts';
import { ROM_KIND_NAMES, ROM_SLOTS, type RomRecord } from './identify.ts';

/** The images of a profile's slots; an empty slot has none. */
export type RomSlots = Readonly<Partial<Record<RomKind, RomRecord>>>;

export type RomWarningCode = 'kernal-without-basic' | 'unknown-dump' | 'other-kind';

export interface RomWarning {
  readonly code: RomWarningCode;
  /** The slot the warning is about. */
  readonly slot: RomKind;
  readonly text: string;
}

/** The text of the warning about a KERNAL without a BASIC. */
export const KERNAL_WITHOUT_BASIC = 'The profile has a KERNAL but no BASIC, and the machine needs both to start.';

/** The warnings about `slots`: a KERNAL without a BASIC first, then each slot's, in the order of `ROM_SLOTS`. */
export function romWarnings(slots: RomSlots): RomWarning[] {
  const warnings: RomWarning[] = [];
  if (slots.kernal !== undefined && slots.basic === undefined) {
    warnings.push({ code: 'kernal-without-basic', slot: 'kernal', text: KERNAL_WITHOUT_BASIC });
  }
  for (const slot of ROM_SLOTS) {
    const image = slots[slot];
    if (image === undefined) {
      continue;
    }
    const name = ROM_KIND_NAMES[slot];
    if (image.part === null) {
      const text = `The ${name} image is an unknown dump, SHA-1 ${image.sha1}: it runs as it is.`;
      warnings.push({ code: 'unknown-dump', slot, text });
    } else if (image.kind !== slot) {
      const text = `The ${name} slot holds ${image.part}, ${image.label}, a ${ROM_KIND_NAMES[image.kind]} image.`;
      warnings.push({ code: 'other-kind', slot, text });
    }
  }
  return warnings;
}

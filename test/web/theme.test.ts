// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The page's theme from NCode's brand (ADR-0095, item 3): the palette of each colour scheme, the type, the variants
// without their roles and the flat elevations of `mui/instrument.json` in the NCodeGroup/brand release the page
// vendors.

import { describe, expect, it } from 'vitest';
import {
  BRAND_VARIANTS,
  brandShadows,
  createBrandTheme,
  ELEVATIONS,
  variantStyle,
} from '../../packages/web/src/app/theme.ts';

/** The elevations a page's controls, papers and cards sit at, which the brand draws flat. */
const FLAT_ELEVATIONS = 8;
const theme = createBrandTheme();

/** The colours the test reads from a colour scheme's palette. */
interface SchemePalette {
  readonly primary: { readonly main: string };
  readonly background: { readonly default: string };
}

/** The palette MUI resolved for `scheme`: its `Theme` type names `colorSchemes` only where CSS variables are on. */
function palette(scheme: 'light' | 'dark'): SchemePalette | undefined {
  const { colorSchemes } = theme as unknown as { colorSchemes: Record<string, { palette: SchemePalette }> };
  return colorSchemes[scheme]?.palette;
}

describe("the page's theme", () => {
  it("takes NCode's blue as the primary colour of the light scheme", () => {
    expect(palette('light')?.primary.main).toBe('#0033CC');
  });

  it("takes the brand's primary colour of the dark scheme", () => {
    expect(palette('dark')?.primary.main).toBe('#809FFF');
  });

  it("takes the brand's page colour as the background of the light scheme", () => {
    expect(palette('light')?.background.default).toBe('#E9E9E4');
  });

  it("takes the brand's page colour as the background of the dark scheme", () => {
    expect(palette('dark')?.background.default).toBe('#0A0A08');
  });

  it('sets the type in Instrument Sans', () => {
    expect(theme.typography.fontFamily?.split(', ')[0]).toBe('"Instrument Sans Variable"');
  });

  it('sets the page title in the title role', () => {
    expect([theme.typography.h1.fontSize, theme.typography.h1.fontWeight]).toEqual(['2.5rem', 600]);
  });

  it('keeps the labels of the keys in sentence case', () => {
    expect(theme.typography.button.textTransform).toBe('none');
  });

  it('sets no type role as CSS', () => {
    expect(BRAND_VARIANTS.filter((name) => 'role' in theme.typography[name])).toEqual([]);
  });

  it('draws the elevations of controls, papers and cards flat', () => {
    expect(theme.shadows.slice(0, FLAT_ELEVATIONS)).toEqual(new Array<string>(FLAT_ELEVATIONS).fill('none'));
  });

  it('takes the radius of a control', () => {
    expect(theme.shape.borderRadius).toBe(6);
  });
});

describe('brandShadows', () => {
  it('refuses a list that is not 25 long', () => {
    expect(() => brandShadows(['none'])).toThrow(
      `the brand gives 1 shadows from none, MUI takes ${ELEVATIONS} from none`,
    );
  });

  it('refuses a list whose first shadow is not none', () => {
    const list = new Array<string>(ELEVATIONS).fill('0 1px 2px black');
    expect(() => brandShadows(list)).toThrow(
      `the brand gives ${ELEVATIONS} shadows from 0 1px 2px black, MUI takes ${ELEVATIONS} from none`,
    );
  });
});

describe('variantStyle', () => {
  it('refuses a variant the brand does not set', () => {
    expect(() => variantStyle({}, 'h1')).toThrow('the brand sets no typography variant h1');
  });
});

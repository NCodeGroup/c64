// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The page's theme: NCode's look for MUI, from `mui/instrument.json` of the NCodeGroup/brand release that
// `packages/web/vendor/brand/brand.lock.json` pins (ADR-0095, item 3). It takes the palette of the light and the dark
// colour scheme, which the page follows from the system, the type and its variants, the radius, the spacing unit and
// the flat elevations. The C64's screen keeps its own colours.

import {
  createTheme,
  type PaletteOptions,
  type Shadows,
  type Theme,
  type TypographyStyle,
  type TypographyVariant,
} from '@mui/material/styles';
import instrument from '../../vendor/brand/mui/instrument.json' with { type: 'json' };

/** The number of elevations MUI's `shadows` holds, from 0 to 24. */
export const ELEVATIONS = 25;

/** The variants MUI names that the brand sets; the brand's own, such as `label` and `value`, MUI does not name. */
export const BRAND_VARIANTS: readonly TypographyVariant[] = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'subtitle1',
  'subtitle2',
  'body1',
  'body2',
  'button',
  'overline',
];

/** One colour scheme of the brand's palette, as `mui/instrument.json` holds it. */
type BrandScheme = typeof instrument.palette.light;

/** One typography variant, as `mui/instrument.json` holds it: its CSS and the type role it is set in. */
interface BrandVariant {
  readonly role: string;
  readonly [property: string]: string | number;
}

/** MUI's palette for one of the brand's colour schemes, without the brand's own roles under `instrument`. */
export function brandPalette(scheme: BrandScheme): PaletteOptions {
  const { primary, secondary, error, warning, info, success, background, text, divider } = scheme;
  return { primary, secondary, error, warning, info, success, background, text, divider };
}

/** MUI's 25 shadows from the brand's list; a list of another length, or one that starts with a shadow, is refused. */
export function brandShadows(list: readonly string[]): Shadows {
  if (list.length !== ELEVATIONS || list[0] !== 'none') {
    throw new Error(`the brand gives ${list.length} shadows from ${list[0]}, MUI takes ${ELEVATIONS} from none`);
  }
  return [...list] as Shadows;
}

/**
 * The CSS of the brand's typography variant `name`, without the type role the brand names it by, which is no CSS
 * property; a variant the brand does not set is refused.
 */
export function variantStyle(variants: Readonly<Record<string, BrandVariant>>, name: string): TypographyStyle {
  const variant = variants[name];
  if (variant === undefined) {
    throw new Error(`the brand sets no typography variant ${name}`);
  }
  const { role: _role, ...style } = variant;
  return style as TypographyStyle;
}

/** The page's theme: the brand's colour schemes, type, radius, spacing and elevations. */
export function createBrandTheme(): Theme {
  const { typography } = instrument;
  return createTheme({
    colorSchemes: {
      light: { palette: brandPalette(instrument.palette.light) },
      dark: { palette: brandPalette(instrument.palette.dark) },
    },
    typography: {
      fontFamily: typography.fontFamily,
      fontSize: typography.fontSize,
      fontWeightRegular: typography.fontWeightRegular,
      fontWeightMedium: typography.fontWeightMedium,
      fontWeightBold: typography.fontWeightBold,
      ...Object.fromEntries(BRAND_VARIANTS.map((name) => [name, variantStyle(typography.variants, name)])),
    },
    shape: { borderRadius: instrument.shape.borderRadius },
    spacing: instrument.spacing,
    // The light scheme's shadows serve both schemes: MUI's theme holds one list, and the brand's light and dark
    // lists differ only from elevation 8 up, where the dark shadow is darker and the page draws nothing.
    shadows: brandShadows(instrument.shadows.light),
  });
}

// src/components/AppLogo.js
import React from 'react';
import { Image } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

// The two badge variants that ship with the app (transparent background,
// gold #D4BD40 frame — source files in ReunioLogo/):
//   logo-dark.png  : pale #F4F8F5 tiles  -> reads on DARK / brand-green surfaces
//   logo-light.png : green #104B38 tiles -> reads on LIGHT surfaces
// The monogram grid spells REUNIO; letters are cut-outs, so the surface
// behind the badge shows through them — pick the variant that contrasts
// with that surface.
const BADGE_DARK = require('../../assets/logo-dark.png');
const BADGE_LIGHT = require('../../assets/logo-light.png');

export default function AppLogo({ size = 40, variant = 'auto', style }) {
  const { isDark } = useTheme();
  // 'brand' locks the pale badge for surfaces that are brand-green in BOTH
  // modes (header bar, boot screen, login hero, native splash) — the app's
  // default look. 'auto' follows the theme so the badge stays legible on
  // theme backgrounds (cards, fallbacks, page surfaces).
  const source = variant === 'brand' || isDark ? BADGE_DARK : BADGE_LIGHT;
  return (
    <Image
      source={source}
      style={[{ width: size, height: size }, style]}
      resizeMode="contain"
      accessibilityIgnoresInvertColors
    />
  );
}

// src/components/AppBackground.js
// App-wide dimmed backdrop: the alumni background artwork at low opacity
// so content stays readable. Opacity adapts to the theme — dark surfaces
// swallow the artwork, so it runs stronger there. Place as the FIRST child
// of a root container whose own background is transparent.
// Usage: <View style={{ flex: 1, backgroundColor: 'transparent' }}><AppBackground />...</View>
import React from 'react';
import { ImageBackground, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

export default function AppBackground({ opacity, darkOpacity }) {
  const { theme } = useTheme();
  const resolved =
    opacity ??
    (theme.mode === 'dark' ? (darkOpacity ?? 0.5) : 0.1);
  return (
    <ImageBackground
      source={require('../../assets/background.png')}
      // react-native-web's <Image> injects the asset's intrinsic pixel size
      // (background.png is 2000x4000) as inline width/height. absoluteFill
      // only sets insets, so nothing overrode it: the layer grew to
      // 2000x4000 and made the whole document scrollable on web (the login
      // page appeared to scroll under its fixed card). Explicit 100%
      // dimensions override the injected intrinsic size and still resolve
      // against the parent on native.
      style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
      imageStyle={{ opacity: resolved }}
      resizeMode="cover"
      pointerEvents="none"
    />
  );
}

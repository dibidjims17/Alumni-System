// src/components/LoadError.js
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { WifiOff } from 'lucide-react-native';
import PrimaryButton from './ui/PrimaryButton';
import { useTheme } from '../theme/ThemeContext';

// A request that never got an HTTP response means the device couldn't
// reach the server at all (offline, wrong network, or API down). The
// session-expiry error also has no response, but it logs the user out
// instead of showing a retry — exclude it here.
export function isOfflineError(error) {
  return (
    !!error &&
    error.response === undefined &&
    !/session has expired/i.test(error.message || '')
  );
}

// Copy for a failed request: the offline variant when the device never
// reached the server, otherwise the server's own message or the caller's
// fallback. Used by LoadError and by the inline action-error texts
// (RSVP, apply, save) that replaced the old error popups.
export function errorMessage(error, fallback) {
  if (isOfflineError(error)) {
    return 'No internet connection. Check your Wi-Fi or mobile data and try again.';
  }
  return error?.response?.data?.message || fallback;
}

// Shared load-failure state, matching the Profile screen's pattern:
// a centered message with a Retry button where the content would be,
// instead of a popup the user has to sit through and dismiss.
//
// When the failure is a network error (no HTTP response at all), it
// shows a Wi-Fi-off icon with a "No internet connection" message so
// an offline device reads differently from a server error.
//
// Props:
//   error   - the caught error (drives offline detection + server message)
//   message - fallback copy, e.g. "Couldn't load events. ..."
//   onRetry - refetch handler
//   style   - extra container style (e.g. { flex: 1 } for full-screen use)
export default function LoadError({ error, message, onRetry, style }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const offline = isOfflineError(error);

  return (
    <View style={[styles.block, style]}>
      {offline && <WifiOff size={38} color={c.textMuted} />}
      <Text style={[styles.text, { color: c.textMuted }]}>
        {errorMessage(error, message)}
      </Text>
      <PrimaryButton title="Retry" onPress={onRetry} style={styles.retry} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  text: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  // Hug the "Retry" label instead of stretching across the screen
  // (the old alignSelf: 'stretch' made the button consume all width).
  // The block already centers its children, so the pill stays centered.
  retry: { paddingHorizontal: 28 },
});

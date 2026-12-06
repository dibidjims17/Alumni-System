// src/components/ui/PrimaryButton.js
import React from 'react';
import { Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';

// forwardRef so the trial tour can measure/outline the exact button a
// gated stop asks testers to press (see pilotTour/tourHighlight.js).
const PrimaryButton = React.forwardRef(function PrimaryButton(
  { title, onPress, disabled = false, loading = false, style },
  ref
) {
  const { theme } = useTheme();
  const c = theme.colors;
  const isDisabled = disabled || loading;

  return (
    <TouchableOpacity
      ref={ref}
      style={[
        styles.button,
        { backgroundColor: c.primary },
        // Disabled: muted surface instead of white-on-tint (unreadable).
        isDisabled && { backgroundColor: c.surfaceAlt },
        style,
      ]}
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.85}
    >
      {loading ? (
        <ActivityIndicator color={isDisabled ? c.textMuted : c.onPrimary} />
      ) : (
        <Text style={[styles.text, { color: isDisabled ? c.textMuted : c.onPrimary }]}>
          {title}
        </Text>
      )}
    </TouchableOpacity>
  );
});

export default PrimaryButton;

const styles = StyleSheet.create({
  button: {
    paddingVertical: 14,
    borderRadius: 10, // portal button radius
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: 15,
    fontWeight: '700',
  },
});

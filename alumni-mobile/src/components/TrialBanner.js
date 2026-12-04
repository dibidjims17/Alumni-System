// src/components/TrialBanner.js
//
// Persistent slim banner that marks the whole build as a trial release for
// data gathering. It sits ABOVE the navigator in AppNavigator (so it is
// visible on every screen) and can be dismissed for the current session
// only — the state lives in this component, so a reload brings it back.
// Brand colors are fixed (same rule as the login hero), independent of
// the light/dark theme.
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TriangleAlert, X } from 'lucide-react-native';

const BRAND_DEEP = '#203C31';
const GOLD = '#D4BD40';
const FOREGROUND = '#F2F6EE';

export default function TrialBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.bar}>
        <TriangleAlert size={14} color={GOLD} />
        <Text style={styles.text} numberOfLines={1}>
          Trial build — for data gathering only
        </Text>
        <TouchableOpacity
          style={styles.close}
          onPress={() => setDismissed(true)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Dismiss trial notice"
        >
          <X size={15} color={FOREGROUND} />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: BRAND_DEEP },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: BRAND_DEEP,
    borderBottomWidth: 2,
    borderBottomColor: GOLD,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  text: {
    flex: 1,
    color: FOREGROUND,
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  close: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

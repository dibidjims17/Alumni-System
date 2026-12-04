// src/navigation/navRef.js
import { createNavigationContainerRef } from '@react-navigation/native';

// The trial banner/tour pill render OUTSIDE <NavigationContainer> (they
// float above it in AppNavigator), so they cannot use useNavigation().
// This shared ref lets the tour pill drive the same container instead.
export const navigationRef = createNavigationContainerRef();

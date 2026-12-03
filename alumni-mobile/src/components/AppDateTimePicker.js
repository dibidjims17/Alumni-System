// src/components/AppDateTimePicker.js
import React from 'react';
import DateTimePicker from '@react-native-community/datetimepicker';

// Thin wrapper so web can swap in a browser date input behind one API.
// textColor is a web-only styling hint and is dropped on native.
export default function AppDateTimePicker({ textColor, ...props }) {
  return <DateTimePicker {...props} />;
}

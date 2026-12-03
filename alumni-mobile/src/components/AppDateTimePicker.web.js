// src/components/AppDateTimePicker.web.js
import React, { useRef } from 'react';

function isoDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Browser stand-in for the native date picker. Keeps the native onChange
// contract: ({ type: 'set' }, pickedDate) when a date is chosen and
// ({ type: 'dismissed' }, null) when the picker closes without one, so the
// calling screen can stay platform-agnostic.
export default function AppDateTimePicker({ value, onChange, maximumDate, textColor }) {
  const pickedRef = useRef(false);

  function handleChange(event) {
    const text = event.target.value;
    if (!text) return;
    const [year, month, day] = text.split('-').map(Number);
    pickedRef.current = true;
    onChange({ type: 'set' }, new Date(year, month - 1, day));
  }

  function handleBlur() {
    if (pickedRef.current) return;
    onChange({ type: 'dismissed' }, null);
  }

  return (
    <input
      type="date"
      autoFocus
      value={value ? isoDate(value) : ''}
      max={maximumDate ? isoDate(maximumDate) : undefined}
      onChange={handleChange}
      onBlur={handleBlur}
      style={{
        height: 46,
        width: '100%',
        boxSizing: 'border-box',
        padding: '0 12px',
        fontSize: 14,
        color: textColor || 'inherit',
        background: 'transparent',
        border: '1px solid rgba(128, 128, 128, 0.4)',
        borderRadius: 10,
      }}
    />
  );
}

// src/components/PdfPreview.js
import React from 'react';
import Pdf from 'react-native-pdf';

// Native PDF preview backed by react-native-pdf (web uses PdfPreview.web.js,
// which embeds the browser's built-in PDF viewer instead).
export default function PdfPreview({ uri, style }) {
  return (
    <Pdf
      source={{ uri }}
      style={style}
      onError={(err) => console.log('PDF RENDER ERROR:', err)}
    />
  );
}

// src/components/PdfPreview.web.js
import React from 'react';

// The native PDF renderer has no web build, so the preview blob URL is
// handed to the browser's built-in PDF viewer inside an iframe.
export default function PdfPreview({ uri, style }) {
  if (!uri) return null;
  return (
    <iframe
      src={uri}
      title="Resume preview"
      style={{ width: '100%', height: '100%', border: 'none', ...(style || {}) }}
    />
  );
}

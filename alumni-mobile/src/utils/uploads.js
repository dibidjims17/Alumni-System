// src/utils/uploads.js
import { Platform } from 'react-native';

// Appends a picked file to a FormData body. React Native's FormData
// understands {uri, name, type} objects, but the browser's FormData would
// stringify one to "[object Object]" — so on web the file is read into a
// Blob first (the document picker hands out blob: object URLs) and the
// filename is passed as the third argument.
export async function appendUpload(formData, field, uri, name, type) {
  if (Platform.OS !== 'web') {
    formData.append(field, { uri, name, type });
    return;
  }

  const res = await fetch(uri);
  if (!res.ok) throw new Error(`Could not read the file "${name}".`);
  let blob = await res.blob();
  if (type && blob.type !== type) {
    blob = new Blob([blob], { type });
  }
  formData.append(field, blob, name);
}

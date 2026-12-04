// src/utils/trialAssets.js
//
// Turns a bundled asset (the sample files the trial build pre-attaches)
// into an uploadable {uri, name, mimeType} file. Depending on platform
// and asset type, Metro's require() yields one of three shapes (the same
// set expo-asset's Asset.fromModule accepts):
//   - string  → the URI directly (web exports non-image assets this way,
//               e.g. sample-resume.pdf)
//   - object  → an inline asset {uri, width, height} (web exports small
//               images this way, e.g. sample-certificate.png)
//   - number  → an AssetRegistry id, resolved here the way RNW's Image
//               does on web, or via Image.resolveAssetSource on native
// Every branch is defensive — an unresolvable asset returns null so the
// pre-fill path degrades to "no sample attached" instead of crashing.
import { Image, Platform, AssetRegistry } from 'react-native';

export function bundledFile(moduleId, name, mimeType) {
  try {
    // Already a URI (Metro inlines non-image assets on web).
    if (typeof moduleId === 'string') {
      return { uri: moduleId, name, mimeType, isSample: true };
    }
    // Inline asset object (Metro inlines small images on web).
    if (moduleId && typeof moduleId === 'object') {
      const uri =
        typeof moduleId.uri === 'string'
          ? moduleId.uri
          : moduleId.httpServerLocation && moduleId.name && moduleId.type
            ? `${moduleId.httpServerLocation}/${moduleId.name}.${moduleId.type}`
            : null;
      return uri ? { uri, name, mimeType, isSample: true } : null;
    }
    if (typeof moduleId !== 'number') return null;

    let uri = null;
    if (Platform.OS === 'web') {
      const asset =
        AssetRegistry && typeof AssetRegistry.getAssetByID === 'function'
          ? AssetRegistry.getAssetByID(moduleId)
          : null;
      if (asset) {
        // Same formula react-native-web's Image uses internally.
        const scale = (asset.scales && asset.scales[0]) || 1;
        const suffix = scale !== 1 ? `@${scale}x` : '';
        uri = `${asset.httpServerLocation}/${asset.name}${suffix}.${asset.type}`;
      }
    } else if (typeof Image.resolveAssetSource === 'function') {
      uri = Image.resolveAssetSource(moduleId)?.uri || null;
    }

    return uri ? { uri, name, mimeType, isSample: true } : null;
  } catch (err) {
    return null;
  }
}

// USB development: the phone reaches this machine through
// `adb reverse tcp:5207 tcp:5207`, so the device's localhost is the PC's
// API. For LAN testing from another device, set this back to the PC's
// Wi-Fi IP (and drop the adb reverse).
const LOCAL_IP = 'localhost';
const PORT = '5207';

// Expo CLI inlines statically referenced EXPO_PUBLIC_ variables. EAS preview
// and production profiles supply the Railway URL; local Metro development
// falls back to the current LAN API.
export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || `http://${LOCAL_IP}:${PORT}/api`
).replace(/\/+$/, '');

// Trial build (data gathering): when true the app boots straight into an
// auto-created per-browser guest account instead of the login screen, the
// forms come pre-filled with clearly labelled sample data, and trial-only
// chrome (banner + tour pill) is shown. Inlined at build time — the
// Cloudflare Pages build must set EXPO_PUBLIC_TRIAL_MODE=true; every other
// build (EAS APK, local dev without the var) stays a normal app.
export const TRIAL_MODE = process.env.EXPO_PUBLIC_TRIAL_MODE === 'true';

// Final stop of the trial tour: the feedback Google Form.
export const TRIAL_FEEDBACK_URL = 'https://forms.gle/MuJNcUaoNbBGFSqL8';

// Google Sign-In (mobile + Expo web share the same Web client id).
// 1. Create OAuth clients in Google Cloud Console (or Firebase):
//    - Web application client  -> paste its ID here AND into backend appsettings "Google:ClientId"
//    - Android client (package com.dibidjims17.alumnimobile + SHA-1 from EAS/Play Console)
// 2. Rebuild the dev client / APK after adding the plugin in app.json:
//      npx expo prebuild --clean ; npx eas build -p android --profile preview
export const GOOGLE_WEB_CLIENT_ID =
  '107288328013-dpl55ntjp3almhl1rb65nflg59mtjfac.apps.googleusercontent.com';

export const isGoogleConfigured = () =>
  GOOGLE_WEB_CLIENT_ID &&
  !GOOGLE_WEB_CLIENT_ID.startsWith('PASTE_YOUR_');

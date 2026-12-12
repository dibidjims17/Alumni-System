// app.config.js — dynamic config layered on top of app.json.
//
// Two APKs are built from this one codebase:
//   - "preview"        -> regular build (no EXPO_PUBLIC_TRIAL_MODE)
//   - "preview-trial"  -> trial build  (EXPO_PUBLIC_TRIAL_MODE=true)
//
// The trial build gets its OWN package name and launcher name so both
// apps can be installed side-by-side on one phone. Regular builds and
// local dev keep the exact identity defined in app.json.
const isTrialBuild =
  process.env.EAS_BUILD === 'true' &&
  process.env.EXPO_PUBLIC_TRIAL_MODE === 'true';

module.exports = ({ config }) => {
  if (!isTrialBuild) return config;

  return {
    ...config,
    name: 'Reunio Trial',
    android: {
      ...config.android,
      package: 'com.dibidjims17.alumnimobile.trial',
    },
  };
};

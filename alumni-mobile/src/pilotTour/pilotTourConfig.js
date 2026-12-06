// src/pilotTour/pilotTourConfig.js
//
// Mobile counterpart of alumni-admin/src/pilotTour/pilotTourConfig.js:
// same version and status model (so pilot feedback lines up across the two
// surfaces), different stops — the phone navigates with React Navigation
// instead of the admin router. Gated by the trial build flag
// (EXPO_PUBLIC_TRIAL_MODE); this surface has no remote kill switch (the
// /AppConfig endpoint only exists on the admin pilot branch today).
import { TRIAL_MODE, TRIAL_FEEDBACK_URL } from '../config';

export const PILOT_TOUR_CONFIG = {
  enabled: TRIAL_MODE,
  version: 'pilot-tour-v1',
  feedbackFormUrl: TRIAL_FEEDBACK_URL,
};

// Stops a trial tester can actually reach as a guest. `route` is handed to
// navigationRef.navigate(); `graduateOnly` mirrors the admin's
// superAdminOnly filtering (non-graduates get the Correction tab instead of
// Career/Profile, so those stops would be unreachable for them).
// `external: true` opens feedbackFormUrl instead of navigating — the tour
// deliberately ends at the feedback Google Form.
export const PILOT_TOUR_STEPS = [
  {
    key: 'home',
    title: 'Home feed',
    destination: 'Home',
    description:
      'News and events from the Alumni Office land here first — scroll the feed.',
    route: { name: 'HomeTab' },
  },
  {
    key: 'news',
    title: 'News & events',
    destination: 'Community',
    description:
      'Browse posts and events, and try suggesting a post of your own.',
    route: { name: 'CommunityTab' },
  },
  {
    key: 'directory',
    title: 'Alumni directory',
    destination: 'Community > Directory',
    description: 'Search for batchmates and open an alumni card.',
    route: { name: 'CommunityTab', params: { screen: 'Directory' } },
  },
  {
    key: 'resume',
    title: 'Résumé (sample)',
    destination: 'Profile > Résumé',
    description:
      'A sample résumé is pre-selected for you — review it, then tap Upload & Auto-fill Profile.',
    route: { name: 'ProfileTab', params: { screen: 'Resume' } },
    graduateOnly: true,
    // Hard gate: the stop only unlocks when the real action succeeds.
    gated: true,
    proofLabel: 'Upload & Auto-fill Profile',
  },
  {
    key: 'career-proof',
    title: 'Career proof (sample)',
    destination: 'Career > Career & Employment',
    description:
      'Sample job details and sample documents are attached — review everything, then tap Submit for Review.',
    route: { name: 'CareerTab', params: { screen: 'CareerProof' } },
    graduateOnly: true,
    // Hard gate: the stop only unlocks when the real action succeeds.
    gated: true,
    proofLabel: 'Submit for Review',
  },
  {
    key: 'tracer',
    title: 'Graduate tracer study',
    destination: 'Profile > Tracer Study',
    description:
      'The alumni office needs this short questionnaire from every graduate.',
    route: { name: 'ProfileTab', params: { screen: 'TracerStudy' } },
    graduateOnly: true,
    // Hard gate: the stop only unlocks when the questionnaire is submitted.
    gated: true,
    proofLabel: 'Submit the tracer study',
  },
  {
    key: 'feedback',
    title: 'Feedback form',
    destination: 'Google Form',
    description:
      'Last stop: tell us what worked and what did not — use your pilot code if the form asks for it.',
    external: true,
  },
];

export const TERMINAL_TOUR_STATUSES = new Set(['tried', 'skipped', 'not_applicable']);

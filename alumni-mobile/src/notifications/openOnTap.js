// src/notifications/openOnTap.js
//
// Opens the screen a push notification is about when the user taps it.
// Mirrors the type→screen mapping NotificationsScreen uses for in-app taps,
// but drives the container through navigationRef because a tap can arrive
// before (or outside) any mounted screen — including cold start.
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { navigationRef } from '../navigation/navRef';

// Push data survives FCM's string-only extras, so coerce ids back to numbers
// before they reach screens that compare them against API values.
function toId(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function routeFor(data, isGraduate) {
  switch (data.type) {
    // CareerTab is graduate-only — undergrads fall back to Home (the same
    // silent fallback NotificationsScreen applies).
    case 'APPLICATION_STATUS':
      return isGraduate
        ? { name: 'CareerTab', params: { screen: 'MyApplications' } }
        : { name: 'HomeTab' };
    case 'CAREER_REMINDER':
    case 'CAREER_RESUBMIT_REMINDER':
    case 'CAREER_REVIEW':
      return isGraduate
        ? { name: 'CareerTab', params: { screen: 'CareerProof' } }
        : { name: 'HomeTab' };
    case 'JOB':
      return isGraduate
        ? {
            name: 'CareerTab',
            params: { screen: 'JobDetail', params: { jobId: toId(data.relatedId) } },
          }
        : { name: 'HomeTab' };
    case 'EVENT':
      return {
        name: 'CommunityTab',
        params: { screen: 'EventDetail', params: { eventId: toId(data.relatedId) } },
      };
    case 'NEWS':
    case 'MENTION':
    case 'COMMENT_REPLY':
      return {
        name: 'CommunityTab',
        params: { screen: 'NewsDetail', params: { newsId: toId(data.relatedId) } },
      };
    case 'RESUME_NUDGE':
      return { name: 'ProfileTab', params: { screen: 'Resume' } };
    default:
      // SUGGESTION and unknown types have no meaningful target — stay put;
      // the notification is still listed in the in-app inbox.
      return null;
  }
}

// Subscribes to notification taps for the current session. `isTabsRoot`
// reports whether the tab navigator is the active root: taps arriving on the
// login/change-password/tracer screens have no Career/Community/Profile
// routes to navigate to, so they are retried briefly and then dropped (the
// in-app inbox still holds the notification).
export function useOpenNotificationOnTap(student, isTabsRoot) {
  const studentRef = useRef(student);
  const isTabsRootRef = useRef(isTabsRoot);
  useEffect(() => {
    studentRef.current = student;
    isTabsRootRef.current = isTabsRoot;
  }, [student, isTabsRoot]);

  useEffect(() => {
    if (Platform.OS === 'web') return; // browsers have no notification taps

    let retryTimer = null;

    const open = (response) => {
      // Handle each response exactly once — expo keeps the last response
      // until cleared, so a stale one would re-navigate on every launch.
      try {
        Notifications.clearLastNotificationResponse();
      } catch (err) {
        // ignore — best effort
      }

      if (response && response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
        return; // dismissal / quick-action, not a tap
      }

      const data = response?.notification?.request?.content?.data;
      if (!data?.type) return;

      // A tap can beat session restore (cold start) and the tab navigator
      // (auth/change-password/tracer roots) — retry briefly, then give up.
      const attempt = (remaining) => {
        const current = studentRef.current;
        if (!current || !isTabsRootRef.current() || !navigationRef.isReady()) {
          if (remaining > 0) {
            retryTimer = setTimeout(() => attempt(remaining - 1), 250);
          }
          return;
        }
        const route = routeFor(data, current.schoolYear === 'Graduate');
        if (!route) return;
        navigationRef.navigate(route.name, route.params);
      };
      attempt(40); // ~10s window to survive slow session restore
    };

    const sub = Notifications.addNotificationResponseReceivedListener(open);
    // Cold start: the tap that launched the app reaches us only through the
    // stored last response (the listener above covers taps while running).
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) open(response);
      })
      .catch(() => {
        // no stored response — normal launch
      });

    return () => {
      sub.remove();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);
}

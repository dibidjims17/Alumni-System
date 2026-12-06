// src/pilotTour/tourProof.js
//
// Tiny module-level pub/sub that lets screens tell the trial tour pill
// "the real action for this stop just happened" (tracer submitted, résumé
// auto-filled, directory search run, …). The pill is rendered by
// AppNavigator OUTSIDE the navigation container, so it cannot be reached
// with context or navigation events — a plain listener set is the bridge.
//
// Callers: screens call reportTourProof(stepKey) at their success point.
// Consumer: PilotTourPill subscribes on mount and auto-marks the stop.
// No-op when nothing is subscribed (e.g. trial mode off) and safe to
// call from anywhere, any number of times.

const listeners = new Set();

/** Report that a tour stop's real action completed. Idempotent. */
export function reportTourProof(stepKey) {
  if (!stepKey) return;
  listeners.forEach((fn) => {
    try {
      fn(stepKey);
    } catch {
      // A failing listener must never break the screen that reported.
    }
  });
}

/**
 * Subscribe to proof events. Returns an unsubscribe function.
 * The pill uses this in a useEffect cleanup.
 */
export function subscribeTourProof(fn) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

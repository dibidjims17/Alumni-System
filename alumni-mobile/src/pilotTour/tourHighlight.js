// src/pilotTour/tourHighlight.js
//
// Companion to tourProof: the screens behind the hard-gated stops
// (résumé / career proof / tracer) register their action button's ref
// here while focused, and PilotTourPill measures the registered node to
// draw a pulsing glow ring around it — so a tester always sees exactly
// which button performs the stop's real action ("Submit for Review",
// "Continue to Employment", "Upload & Auto-fill Profile", …).
//
// Callers: gated screens call registerTourHighlight(stepKey, ref) inside
// a useFocusEffect (register on focus, unregister on blur) — focus-based
// so a backgrounded screen can never ring a hidden button.
// Consumer: PilotTourPill subscribes and reads getTourHighlight(key).
// No-op when nothing is registered (e.g. trial mode off).

const targets = new Map(); // stepKey -> ref object
const listeners = new Set();

function emit() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // A failing listener must never break the screen that registered.
    }
  });
}

/**
 * Register the action-button ref for a gated stop while its screen is
 * focused. Returns an unregister function (useFocusEffect cleanup).
 */
export function registerTourHighlight(stepKey, ref) {
  if (!stepKey || !ref) return () => {};
  targets.set(stepKey, ref);
  emit();
  return () => unregisterTourHighlight(stepKey, ref);
}

/** Remove a registration — only if it still belongs to that ref. */
export function unregisterTourHighlight(stepKey, ref) {
  if (targets.get(stepKey) === ref) {
    targets.delete(stepKey);
    emit();
  }
}

/** Current registered ref for a stop, or null. */
export function getTourHighlight(stepKey) {
  return (stepKey && targets.get(stepKey)) || null;
}

/** Subscribe to registration changes. Returns an unsubscribe function. */
export function subscribeTourHighlight(fn) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

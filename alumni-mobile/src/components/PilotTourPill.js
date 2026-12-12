// src/components/PilotTourPill.js
//
// Mobile counterpart of alumni-admin/src/components/PilotTourPill.jsx:
// same gating (build flag), status model, participant code and feedback
// flow — but progress lives in AsyncStorage keyed by the signed-in student,
// and stops navigate through the shared navigation ref instead of the
// admin router. Rendered by AppNavigator OUTSIDE the navigation container,
// so it must not use useNavigation().
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
  Linking,
  PanResponder,
  Platform,
  useWindowDimensions,
  Animated,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CheckCircle2,
  Circle,
  ChevronRight,
  ExternalLink,
  Map,
  MinusCircle,
  Move,
  Play,
  RotateCcw,
  X,
} from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { navigationRef } from '../navigation/navRef';
import { alert as appAlert } from './AppAlert';
import {
  PILOT_TOUR_CONFIG,
  PILOT_TOUR_STEPS,
  TERMINAL_TOUR_STATUSES,
} from '../pilotTour/pilotTourConfig';
import { subscribeTourProof } from '../pilotTour/tourProof';
import {
  subscribeTourHighlight,
  getTourHighlight,
} from '../pilotTour/tourHighlight';

const STATUS_LABELS = {
  pending: 'Not started',
  in_progress: 'In progress',
  tried: 'Tried',
  skipped: 'Skipped',
  not_applicable: 'Not applicable',
};

// Same code format as the admin tour so one tester can be matched across
// the two surfaces when the feedback form asks for it.
function createParticipantCode() {
  const time = Date.now().toString(36).slice(-5).toUpperCase();
  const random = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `R-${time}-${random}`;
}

function blankProgress(version = PILOT_TOUR_CONFIG.version) {
  return {
    version,
    participantCode: createParticipantCode(),
    startedAt: null,
    completedAt: null,
    feedbackOpenedAt: null,
    statuses: {},
  };
}

const statusFor = (progress, key) => progress?.statuses?.[key] || 'pending';

// Keeps a dragged pill fully on-screen: 8px edge margins, and 64px of
// bottom clearance so it can never sit on top of the ~56px tab bar.
function clampPos(pos, w, h, winW, winH) {
  const minL = 8;
  const maxL = Math.max(minL, winW - w - 8);
  const minT = 8;
  const maxT = Math.max(minT, winH - h - 64);
  return {
    left: Math.min(maxL, Math.max(minL, pos.left)),
    top: Math.min(maxT, Math.max(minT, pos.top)),
  };
}

function StatusIcon({ status, c }) {
  if (status === 'tried') return <CheckCircle2 size={18} color={c.success} />;
  if (status === 'in_progress') return <Play size={18} color={c.info} />;
  if (status === 'skipped' || status === 'not_applicable') {
    return <MinusCircle size={18} color={c.warning} />;
  }
  return <Circle size={18} color={c.textMuted} />;
}

export default function PilotTourPill() {
  const { theme } = useTheme();
  const { student } = useAuth();
  const c = theme.colors;

  const [sheetOpen, setSheetOpen] = useState(false);
  const [progress, setProgress] = useState(null); // null until loaded
  const [selectedKey, setSelectedKey] = useState(null);
  // Brief "✓ Auto-marked: <stop>" message in the pill subtitle after a
  // stop's real action is detected via the tourProof bus.
  const [proofFlash, setProofFlash] = useState(null);
  const proofFlashTimerRef = useRef(null);
  // ── Gated-stop button glow ────────────────────────────────────
  // Measured window-space rect of the locked stop's action button
  // (null = no ring), plus a version counter bumped when screens
  // register/unregister their refs on the tourHighlight bus.
  const [highlightRect, setHighlightRect] = useState(null);
  const [highlightVersion, setHighlightVersion] = useState(0);
  const highlightContainerRef = useRef(null);
  const highlightPulse = useRef(new Animated.Value(0.45));

  // ── Draggable pill position ───────────────────────────────────
  // Absolute left/top inside the full-screen trial wrapper; null keeps
  // the default bottom-right anchor (styles.pillAnchor). Persisted per
  // student so a tester's placement survives a refresh. Drag vs tap is
  // decided by movement: taps stay on the body/arrow touchables (they
  // own the gesture below ~6px), the parent only captures past that —
  // RNW touchables allow responder termination by default, so the steal
  // works on the web build; the touchable cancels without firing onPress.
  const posKey = student
    ? `reunio-trial-pill-pos:${student.id ?? student.studentNumber}`
    : null;
  const [pillPos, setPillPos] = useState(null);
  const [pillSize, setPillSize] = useState(null);
  const [dragging, setDragging] = useState(false);
  const layoutRef = useRef(null); // last onLayout rect of the pill
  const dragRef = useRef(null); // in-flight gesture bookkeeping
  const lastPosRef = useRef(null); // most recently applied position
  const stateRef = useRef({});
  const win = useWindowDimensions();
  // Mutable channel for the once-created PanResponder below.
  stateRef.current = { winW: win.width, winH: win.height, posKey };

  // Load the saved placement (or fall back to the default anchor).
  useEffect(() => {
    let cancelled = false;
    setPillPos(null);
    lastPosRef.current = null;
    if (!posKey) {
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(posKey);
        if (!cancelled && saved) {
          const p = JSON.parse(saved);
          if (p && Number.isFinite(p.left) && Number.isFinite(p.top)) {
            lastPosRef.current = p;
            setPillPos(p);
          }
        }
      } catch {
        // Missing/corrupt value — use the default anchor.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [posKey]);

  // Re-clamp whenever the pill size or window changes (a saved position
  // from a larger window must not strand the pill off a smaller screen).
  useEffect(() => {
    if (!pillPos || !pillSize) return;
    const c = clampPos(pillPos, pillSize.w, pillSize.h, win.width, win.height);
    if (c.left !== pillPos.left || c.top !== pillPos.top) {
      lastPosRef.current = c;
      setPillPos(c);
    }
  }, [pillPos, pillSize, win.width, win.height]);

  function finishDrag() {
    dragRef.current = null;
    setDragging(false);
    const s = stateRef.current;
    if (s.posKey && lastPosRef.current) {
      AsyncStorage.setItem(s.posKey, JSON.stringify(lastPosRef.current)).catch(
        () => {
          // Quota/private-mode failures keep the session working in memory.
        }
      );
    }
  }

  const pan = useMemo(
    () =>
      PanResponder.create({
        // Children keep the tap; this steals the gesture only once
        // movement proves it's a drag (see position block above).
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_evt, g) =>
          Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6,
        onPanResponderGrant: (_evt, g) => {
          const L = layoutRef.current;
          if (!L) return;
          dragRef.current = {
            gx: g.dx,
            gy: g.dy,
            left: L.x,
            top: L.y,
            w: L.w,
            h: L.h,
          };
          setDragging(true);
        },
        onPanResponderMove: (_evt, g) => {
          const d = dragRef.current;
          if (!d) return;
          const s = stateRef.current;
          const next = clampPos(
            { left: d.left + (g.dx - d.gx), top: d.top + (g.dy - d.gy) },
            d.w,
            d.h,
            s.winW,
            s.winH
          );
          lastPosRef.current = next;
          setPillPos(next);
        },
        onPanResponderRelease: finishDrag,
        onPanResponderTerminate: finishDrag,
      }),
    // Created once; it reads live values through refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const isGraduate = student?.schoolYear === 'Graduate';
  // The pill belongs to the tabs root: while a gate screen (forced password
  // change / tracer pre-screening) is up, its destinations don't exist yet.
  const gateActive =
    !!student &&
    (!!student.mustChangePassword || (isGraduate && !student.tracerCompleted));

  const steps = useMemo(
    () => PILOT_TOUR_STEPS.filter((step) => !step.graduateOnly || isGraduate),
    [isGraduate]
  );

  const eligible =
    PILOT_TOUR_CONFIG.enabled && !!student && !gateActive && steps.length > 0;
  const storageKey = eligible
    ? `reunio-trial-tour:${PILOT_TOUR_CONFIG.version}:${student.id ?? student.studentNumber}`
    : null;

  // Per-student progress in AsyncStorage; a version bump resets it (the
  // admin twin keeps the same rule in localStorage).
  useEffect(() => {
    let cancelled = false;
    if (!storageKey) {
      setProgress(null);
      return () => {
        cancelled = true;
      };
    }

    (async () => {
      let next = null;
      try {
        const saved = await AsyncStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          next =
            parsed?.version === PILOT_TOUR_CONFIG.version
              ? { ...blankProgress(), ...parsed, statuses: parsed.statuses || {} }
              : blankProgress();
        }
      } catch {
        // Corrupt or blocked storage — start fresh in memory only.
      }
      if (!cancelled) setProgress(next || blankProgress());
    })();

    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  const commitProgress = useCallback(
    (next) => {
      setProgress(next);
      if (storageKey) {
        AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {
          // Quota/private-mode failures keep the session working in memory.
        });
      }
    },
    [storageKey]
  );

  const completedCount = useMemo(
    () =>
      steps.filter((step) =>
        TERMINAL_TOUR_STATUSES.has(statusFor(progress, step.key))
      ).length,
    [steps, progress]
  );
  const allComplete = steps.length > 0 && completedCount === steps.length;
  const suggestedStep =
    steps.find((step) => statusFor(progress, step.key) === 'in_progress') ||
    steps.find(
      (step) => !TERMINAL_TOUR_STATUSES.has(statusFor(progress, step.key))
    ) ||
    steps[0];
  const selectedStep =
    steps.find((step) => step.key === selectedKey) || suggestedStep;
  const selectedStatus = statusFor(progress, selectedStep?.key);

  // What the pill arrow does on its next click, derived from the
  // advertised step so the subtitle, aria-label and action always agree.
  // Click-driven cycle: pending → jump (records the visit), in_progress →
  // mark Tried and advance (one habitual tap = real progress, so loop-
  // tappers can't get stuck on "Try this feature") — except on GATED
  // stops, where only the real submit (reported through tourProof) can
  // mark Tried, so the arrow re-opens the feature instead — reviewed →
  // advance to the next unreviewed stop, everything reviewed → the
  // feedback form (repeat till the survey).
  const arrowAction = useMemo(() => {
    const step = selectedStep;
    if (!step) return null;
    if (step.external) return { kind: 'jump', step };
    const status = statusFor(progress, step.key);
    if (status === 'pending') return { kind: 'jump', step };
    if (status === 'in_progress') {
      return step.gated
        ? { kind: 'unlock', step }
        : { kind: 'markTried', step };
    }
    // Reviewed — advance to the next unreviewed stop…
    const next =
      suggestedStep &&
      suggestedStep.key !== step.key &&
      !TERMINAL_TOUR_STATUSES.has(statusFor(progress, suggestedStep.key))
        ? suggestedStep
        : steps.find((s) => !TERMINAL_TOUR_STATUSES.has(statusFor(progress, s.key)));
    if (next) return { kind: 'jump', step: next };
    // …or to the feedback form once everything is reviewed.
    const form = steps.find((s) => s.external);
    return form ? { kind: 'jump', step: form } : { kind: 'review', step };
  }, [selectedStep, suggestedStep, steps, progress]);

  // Writes a status map back, stamping started/completed like the admin twin.
  function applyStatuses(base, statuses) {
    const now = new Date().toISOString();
    const nowComplete = steps.every((step) =>
      TERMINAL_TOUR_STATUSES.has(statuses[step.key] || 'pending')
    );
    const next = {
      ...base,
      startedAt: base.startedAt || now,
      statuses,
      completedAt: nowComplete ? base.completedAt || now : null,
    };
    commitProgress(next);
    return next;
  }

  function updateStatus(stepKey, status) {
    const base = progress || blankProgress();
    const statuses = { ...base.statuses, [stepKey]: status };
    applyStatuses(base, statuses);
    if (TERMINAL_TOUR_STATUSES.has(status)) {
      const nextPending = steps.find(
        (step) => !TERMINAL_TOUR_STATUSES.has(statuses[step.key] || 'pending')
      );
      if (nextPending) setSelectedKey(nextPending.key);
    }
  }

  // ── Real-action proof → auto-mark ─────────────────────────────
  // Screens report their success points on the tourProof bus (tracer
  // submitted, résumé auto-filled, search run, …). The matching stop
  // flips to Tried — advancing the pill — UNLESS the tester already
  // made an explicit choice: skipped/not applicable/tried always win,
  // and a gated stop is only ever unlocked by this bus (its manual
  // buttons are hidden until then). One subscription for the pill's
  // lifetime; the handler reads live values through a ref so it never
  // acts on a stale progress map.
  const proofHandlerRef = useRef(null);
  proofHandlerRef.current = (stepKey) => {
    if (!progress) return; // before first load — don't clobber the read
    const step = steps.find((s) => s.key === stepKey);
    if (!step) return; // e.g. a graduate-only stop on a non-graduate
    if (TERMINAL_TOUR_STATUSES.has(statusFor(progress, stepKey))) return;
    updateStatus(stepKey, 'tried');
    setProofFlash(`✓ Auto-marked: ${step.title}`);
    if (proofFlashTimerRef.current) clearTimeout(proofFlashTimerRef.current);
    proofFlashTimerRef.current = setTimeout(() => setProofFlash(null), 2500);
  };

  useEffect(() => {
    const unsubscribe = subscribeTourProof((key) =>
      proofHandlerRef.current(key)
    );
    return () => {
      unsubscribe();
      if (proofFlashTimerRef.current) clearTimeout(proofFlashTimerRef.current);
    };
  }, []);

  // Re-run the measurement pass whenever a screen registers or drops
  // its button ref (and when the advertised stop changes).
  useEffect(
    () => subscribeTourHighlight(() => setHighlightVersion((v) => v + 1)),
    []
  );

  // Which stop, if any, should glow: a gated stop that is still locked
  // (pending/in_progress — never terminal), while its checklist sheet is
  // closed (the backdrop would just dim the ring). The ring only appears
  // when that stop's screen is focused, because screens register their
  // ref through useFocusEffect.
  const highlightKey =
    selectedStep && selectedStep.gated && !sheetOpen &&
    !TERMINAL_TOUR_STATUSES.has(statusFor(progress, selectedStep.key))
      ? selectedStep.key
      : null;

  // Measure the registered button and keep the ring glued to it: the
  // tracer relabels its Continue/Submit button between sections and
  // layouts shift (keyboard, list reflow), so re-measure on a light
  // interval while active. Coordinates are taken relative to the ring's
  // own full-screen container so native status-bar offsets cancel out.
  useEffect(() => {
    if (!highlightKey) {
      setHighlightRect(null);
      return undefined;
    }
    let cancelled = false;

    const measure = () => {
      const targetRef = getTourHighlight(highlightKey);
      const target = targetRef && targetRef.current;
      if (!target) {
        if (!cancelled) setHighlightRect(null);
        return;
      }
      const apply = (x, y, w, h) => {
        if (cancelled) return;
        // display:none / not laid out yet → no ring (never a stale box).
        if (!w || !h) {
          setHighlightRect(null);
          return;
        }
        setHighlightRect({ x, y, w, h });
      };
      const readTarget = (cx, cy) => {
        if (typeof target.measureInWindow === 'function') {
          target.measureInWindow((x, y, w, h) => apply(x - cx, y - cy, w, h));
        } else if (typeof target.getBoundingClientRect === 'function') {
          // Web fallback if a ref ever hands back a raw DOM node.
          const r = target.getBoundingClientRect();
          apply(r.left - cx, r.top - cy, r.width, r.height);
        }
      };
      const container = highlightContainerRef.current;
      if (container && typeof container.measureInWindow === 'function') {
        container.measureInWindow((cx, cy) => readTarget(cx || 0, cy || 0));
      } else {
        readTarget(0, 0);
      }
    };

    measure();
    const id = setInterval(measure, 450);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [highlightKey, highlightVersion]);

  // Soft pulse for the ring: opacity cycles 0.45 → 1 → 0.45 while a
  // rect is active; stops cleanly when the stop unlocks or advances.
  const ringActive = !!highlightRect;
  useEffect(() => {
    if (!ringActive) return undefined;
    const anim = highlightPulse.current;
    anim.setValue(0.45);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 1,
          duration: 620,
          useNativeDriver: false,
        }),
        Animated.timing(anim, {
          toValue: 0.45,
          duration: 620,
          useNativeDriver: false,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [ringActive]);

  function openTour() {
    const current = progress || blankProgress();
    if (!current.startedAt) {
      commitProgress({ ...current, startedAt: new Date().toISOString() });
    }
    // Land the checklist on whatever the arrow would act on next.
    setSelectedKey((arrowAction?.step || suggestedStep)?.key || null);
    setSheetOpen(true);
  }

  // The pill arrow advances the click-driven cycle one phase per click:
  // jump → (come back) → mark Tried → jump → … until the feedback
  // Google Form. The subtitle and aria-label are derived from the same
  // arrowAction, so what the pill says is exactly what this click will do.
  function quickGo() {
    const action = arrowAction;
    if (!action) return;
    if (action.kind === 'markTried') {
      // In-progress stop: one arrow tap marks it Tried and advances to
      // the next unreviewed stop (updateStatus handles both), so users
      // who keep tapping the arrow make progress instead of looping.
      updateStatus(action.step.key, 'tried');
      return;
    }
    if (action.kind === 'unlock') {
      // Gated stop (résumé/tracer/career proof): manual marking is
      // disabled — re-open the feature; only the real submit, reported
      // through the tourProof bus, unlocks this stop.
      openFeature(action.step);
      return;
    }
    if (action.kind === 'review') {
      const current = progress || blankProgress();
      if (!current.startedAt) {
        commitProgress({ ...current, startedAt: new Date().toISOString() });
      }
      setSelectedKey(action.step.key);
      setSheetOpen(true);
      return;
    }
    openFeature(action.step);
  }

  function openFeature(step) {
    if (!step) return;
    // The tour's last stop is the feedback Google Form itself.
    if (step.external) {
      openFeedback(step);
      return;
    }
    if (!TERMINAL_TOUR_STATUSES.has(statusFor(progress, step.key))) {
      updateStatus(step.key, 'in_progress');
    }
    setSheetOpen(false);
    if (navigationRef.isReady()) {
      navigationRef.navigate(step.route.name, step.route.params);
    } else {
      appAlert('Still loading', 'The app is still starting — try again in a moment.');
    }
  }

  async function openFeedback(step) {
    const url = PILOT_TOUR_CONFIG.feedbackFormUrl;
    if (!url) {
      appAlert(
        'Not configured',
        'The feedback form link is missing from this build.'
      );
      return;
    }
    try {
      await Linking.openURL(url);
    } catch (err) {
      appAlert('Could not open', 'The feedback form could not be opened.');
      return;
    }

    const base = progress || blankProgress();
    const statuses = step ? { ...base.statuses, [step.key]: 'tried' } : base.statuses;
    const next = applyStatuses(
      { ...base, feedbackOpenedAt: new Date().toISOString() },
      statuses
    );
    if (step) {
      const nextPending = steps.find(
        (s) => !TERMINAL_TOUR_STATUSES.has(next.statuses[s.key] || 'pending')
      );
      if (nextPending) setSelectedKey(nextPending.key);
    }
  }

  function confirmReset() {
    appAlert(
      'Reset tour?',
      'All local tour progress on this device will be cleared.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            commitProgress(blankProgress());
            setSelectedKey(steps[0]?.key || null);
          },
        },
      ]
    );
  }

  // Puts the draggable pill back on its default bottom-right anchor.
  function resetPillPosition() {
    setPillPos(null);
    lastPosRef.current = null;
    if (posKey) {
      AsyncStorage.removeItem(posKey).catch(() => {});
    }
  }

  if (!eligible || !progress || !selectedStep) return null;

  const pillTitle = allComplete ? 'Tour complete' : `Trial Tour ${completedCount}/${steps.length}`;
  // Subtitle mirrors the arrow's next action: the auto-mark flash wins
  // while shown, then "Unlock: <action>" on a gated in-progress stop,
  // "Mark tried:" when the next click marks an in-progress stop Tried,
  // "Review:" when it opens the Tried/Skip/N/A sheet, otherwise "Next:"
  // for the jump target.
  const adStep = arrowAction?.step || selectedStep;
  const pillSubtitle = proofFlash
    ? proofFlash
    : allComplete
      ? 'Give feedback'
      : arrowAction?.kind === 'unlock'
        ? `Unlock: ${adStep.proofLabel}`
        : arrowAction?.kind === 'markTried'
          ? `Mark tried: ${adStep.destination}`
          : arrowAction?.kind === 'review'
            ? `Review: ${adStep.destination}`
            : `Next: ${adStep.external ? 'Feedback form' : adStep.destination}`;
  const progressPercent = steps.length
    ? Math.round((completedCount / steps.length) * 100)
    : 0;

  // Gated stops (résumé/tracer/career proof) hide manual marking until
  // the real submit unlocks them via the tourProof bus — until then the
  // only way past is doing the actual action on that screen.
  const gatedLock =
    !!selectedStep.gated && !TERMINAL_TOUR_STATUSES.has(selectedStatus);

  const statusColor = (status) => {
    if (status === 'tried') return c.success;
    if (status === 'in_progress') return c.info;
    if (status === 'skipped' || status === 'not_applicable') return c.warning;
    return c.textMuted;
  };

  return (
    <>
      {/* Full-screen, tap-through container holding the pulsing glow
          ring around the locked stop's action button. Rendered before
          the pill so the pill/sheet always paint above it, and
          pointerEvents="none" so it can never swallow a tap. */}
      <View
        ref={highlightContainerRef}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      >
        {highlightRect ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.highlightRing,
              {
                left: highlightRect.x,
                top: highlightRect.y,
                width: highlightRect.w,
                height: highlightRect.h,
                opacity: highlightPulse.current,
              },
            ]}
          />
        ) : null}
      </View>

      <View
        style={[
          styles.pill,
          pillPos
            ? { left: pillPos.left, top: pillPos.top }
            : styles.pillAnchor,
          Platform.OS === 'web'
            ? { cursor: dragging ? 'grabbing' : 'grab' }
            : null,
        ]}
        onLayout={(e) => {
          const { x, y, width, height } = e.nativeEvent.layout;
          layoutRef.current = { x, y, w: width, h: height };
          setPillSize((prev) =>
            prev && prev.w === width && prev.h === height
              ? prev
              : { w: width, h: height }
          );
        }}
        {...pan.panHandlers}
      >
        <TouchableOpacity
          style={styles.pillBody}
          onPress={openTour}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityLabel={`${pillTitle}. ${pillSubtitle}. Open tour checklist`}
        >
          <View style={styles.pillIcon}>
            <Map size={17} color="#203C31" />
          </View>
          <View style={styles.pillLabels}>
            <Text style={styles.pillTitle} numberOfLines={1}>
              {pillTitle}
            </Text>
            <Text style={styles.pillSubtitle} numberOfLines={1}>
              {pillSubtitle}
            </Text>
          </View>
        </TouchableOpacity>
        {/* Arrow advances the click-driven cycle (jump → mark tried → …);
            the sheet stays one tap away via the pill body. */}
        <TouchableOpacity
          style={styles.pillGo}
          onPress={quickGo}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={
            arrowAction?.kind === 'unlock'
              ? `Open ${adStep.destination} to unlock: ${adStep.proofLabel}`
              : arrowAction?.kind === 'markTried'
                ? `Mark ${adStep.destination} as tried`
                : arrowAction?.kind === 'review'
                  ? `Review stop: ${adStep.destination}`
                  : adStep.external
                    ? 'Open feedback form'
                    : `Go to next stop: ${adStep.destination}`
          }
        >
          <ChevronRight size={21} color="#D4BD40" />
        </TouchableOpacity>
      </View>

      <Modal
        visible={sheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSheetOpen(false)}
      >
        <View style={styles.backdrop}>
          <View
            style={[
              styles.sheet,
              { backgroundColor: c.surface, borderColor: c.border },
            ]}
          >
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: c.text }]}>
                Reunio Trial Tour
              </Text>
              <TouchableOpacity
                onPress={() => setSheetOpen(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Close trial tour"
              >
                <X size={20} color={c.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetContent}
              showsVerticalScrollIndicator={false}
            >
              <Text style={[styles.sheetIntro, { color: c.textMuted }]}>
                Try each feature, skip it, or mark it not applicable. This is a
                trial build for data gathering.
              </Text>

              <View style={styles.progressRow}>
                <Text style={[styles.progressLabel, { color: c.text }]}>
                  {completedCount} of {steps.length} reviewed
                </Text>
                <Text style={[styles.progressPercent, { color: c.primary }]}>
                  {progressPercent}%
                </Text>
              </View>
              <View
                style={[styles.progressTrack, { backgroundColor: c.surfaceAlt }]}
              >
                <View
                  style={[
                    styles.progressFill,
                    { backgroundColor: c.primary, width: `${progressPercent}%` },
                  ]}
                />
              </View>

              {/* ── Current stop ─────────────────────────────── */}
              <View
                style={[
                  styles.stopCard,
                  { backgroundColor: c.surfaceAlt, borderColor: c.border },
                ]}
              >
                <Text style={[styles.stopKicker, { color: c.primary }]}>
                  CURRENT STOP
                </Text>
                <Text style={[styles.stopTitle, { color: c.text }]}>
                  {selectedStep.title}
                </Text>
                <Text style={[styles.stopDest, { color: c.primary }]}>
                  {selectedStep.external
                    ? 'Opens: feedback Google Form'
                    : `Go to: ${selectedStep.destination}`}
                </Text>
                <Text style={[styles.stopDesc, { color: c.textMuted }]}>
                  {selectedStep.description}
                </Text>

                {/* Big button = the forward action for this stop's state:
                    pending → open it, in_progress (soft stops) → mark it
                    Tried and advance (the old "Try this feature" here was
                    the loop: testers tapped it forever without ever hitting
                    Tried), in_progress (gated stops) → go do the real
                    action named by proofLabel, terminal → reopen it. */}
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: c.primary }]}
                  onPress={() =>
                    selectedStatus === 'in_progress' && !gatedLock
                      ? updateStatus(selectedStep.key, 'tried')
                      : openFeature(selectedStep)
                  }
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={
                    gatedLock && selectedStatus === 'in_progress'
                      ? `Open ${selectedStep.destination}: ${selectedStep.proofLabel}`
                      : selectedStatus === 'in_progress'
                        ? `Mark ${selectedStep.destination} as tried`
                        : undefined
                  }
                >
                  {selectedStep.external ? (
                    <ExternalLink size={16} color={c.onPrimary} />
                  ) : selectedStatus === 'in_progress' && !gatedLock ? (
                    <CheckCircle2 size={16} color={c.onPrimary} />
                  ) : (
                    <Play size={16} color={c.onPrimary} />
                  )}
                  <Text style={[styles.primaryBtnText, { color: c.onPrimary }]}>
                    {selectedStep.external
                      ? 'Open feedback form'
                      : gatedLock && selectedStatus === 'in_progress'
                        ? selectedStep.proofLabel
                        : selectedStatus === 'in_progress'
                          ? 'Yes, I tried it'
                          : TERMINAL_TOUR_STATUSES.has(selectedStatus)
                            ? 'Open feature again'
                            : 'Try this feature'}
                  </Text>
                </TouchableOpacity>

                {/* Gated + visited-but-not-submitted: spell out exactly
                    what unlocks this stop before the action button. */}
                {gatedLock && selectedStatus === 'in_progress' ? (
                  <Text style={[styles.unlockHint, { color: c.warning }]}>
                    To unlock: {selectedStep.proofLabel}
                  </Text>
                ) : null}

                {/* While in progress, keep a small escape hatch to the
                    feature itself so marking Tried never hides it. Gated
                    stops skip this — their big button already navigates. */}
                {!selectedStep.external &&
                selectedStatus === 'in_progress' &&
                !gatedLock ? (
                  <TouchableOpacity
                    style={styles.openAgainLink}
                    onPress={() => openFeature(selectedStep)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${selectedStep.destination} again`}
                  >
                    <Play size={13} color={c.primary} />
                    <Text style={[styles.openAgainText, { color: c.primary }]}>
                      Open again
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {/* Manual marking is hidden while a gated stop is
                    locked — only the real submit unlocks it. */}
                {gatedLock ? null : (
                  <View style={styles.statusRow}>
                    {[
                      ['tried', 'Tried'],
                      ['skipped', 'Skip'],
                      ['not_applicable', 'N/A'],
                    ].map(([status, label]) => {
                      const active = selectedStatus === status;
                      return (
                        <TouchableOpacity
                          key={status}
                          style={[
                            styles.statusBtn,
                            {
                              backgroundColor: active
                                ? c.tintSuccess
                                : c.surface,
                              borderColor: active ? c.success : c.border,
                            },
                          ]}
                          onPress={() => updateStatus(selectedStep.key, status)}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                        >
                          <Text
                            style={[
                              styles.statusBtnText,
                              { color: active ? c.success : c.text },
                            ]}
                          >
                            {label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* ── Checklist ────────────────────────────────── */}
              <Text style={[styles.checklistTitle, { color: c.text }]}>
                Feature checklist
              </Text>
              {steps.map((step, index) => {
                const status = statusFor(progress, step.key);
                const selected = selectedStep.key === step.key;
                return (
                  <TouchableOpacity
                    key={step.key}
                    style={[
                      styles.checkRow,
                      {
                        backgroundColor: selected ? c.surfaceAlt : c.surface,
                        borderColor: selected ? c.primary : c.border,
                      },
                    ]}
                    onPress={() => setSelectedKey(step.key)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.checkIndex, { color: c.textMuted }]}>
                      {index + 1}
                    </Text>
                    <StatusIcon status={status} c={c} />
                    <View style={styles.checkLabels}>
                      <Text style={[styles.checkTitle, { color: c.text }]}>
                        {step.title}
                      </Text>
                      <Text
                        style={[
                          styles.checkStatus,
                          { color: statusColor(status) },
                        ]}
                      >
                        {STATUS_LABELS[status]}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}

              {/* ── Completion panel ─────────────────────────── */}
              {allComplete ? (
                <View
                  style={[
                    styles.completeCard,
                    { backgroundColor: c.tintSuccess, borderColor: c.success },
                  ]}
                >
                  <CheckCircle2 size={24} color={c.success} />
                  <Text style={[styles.completeTitle, { color: c.text }]}>
                    Tour complete
                  </Text>
                  <Text style={[styles.completeCode, { color: c.textMuted }]}>
                    Pilot code: <Text style={{ fontWeight: '800' }}>{progress.participantCode}</Text>{' '}
                    — use this code if the feedback form asks for it.
                  </Text>
                  <TouchableOpacity
                    style={[styles.completeBtn, { backgroundColor: c.success }]}
                    onPress={() =>
                      openFeedback(
                        steps.find((step) => step.external) || null
                      )
                    }
                    activeOpacity={0.85}
                    accessibilityRole="button"
                  >
                    <ExternalLink size={16} color={c.onPrimary} />
                    <Text style={[styles.primaryBtnText, { color: c.onPrimary }]}>
                      Open feedback form
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <Text style={[styles.footerNote, { color: c.textMuted }]}>
                The tour never publishes, approves, or deletes anything for you —
                every action still needs your confirmation.
              </Text>
              <View style={styles.resetRow}>
                <TouchableOpacity
                  onPress={confirmReset}
                  style={styles.resetBtn}
                  accessibilityRole="button"
                >
                  <RotateCcw size={14} color={c.danger} />
                  <Text style={[styles.resetText, { color: c.danger }]}>
                    Reset local tour progress
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={resetPillPosition}
                  style={styles.resetBtn}
                  accessibilityRole="button"
                >
                  <Move size={14} color={c.textMuted} />
                  <Text style={[styles.resetText, { color: c.textMuted }]}>
                    Reset pill position
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  // Floating pill — position:absolute; anchored bottom-right by default
  // (bottom must clear ~56px of tab bar or the pill covers the rightmost
  // Profile tab) or moved by drag via left/top from pillPos.
  pill: {
    position: 'absolute',
    zIndex: 200,
    flexDirection: 'row',
    alignItems: 'stretch',
    maxWidth: 244,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#D4BD40',
    backgroundColor: '#203C31',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
    overflow: 'hidden',
  },
  // Default anchor, applied only while the pill has never been dragged.
  // Sits well above the tab bar so it clears bottom content (the CTA
  // button and snapshot cards) instead of crowd-ing them.
  pillAnchor: {
    right: 16,
    bottom: 140,
  },
  pillBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 13,
    flexShrink: 1,
  },
  pillGo: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 11,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(212,189,64,0.35)',
  },
  pillIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#D4BD40',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  // flexBasis must be 'auto' — NOT the flex:1 shorthand's implicit 0.
  // This pill is shrink-to-fit (maxWidth 244, no width), and in Yoga
  // (Android) a flexBasis-0 child of an auto-width row measures 0: the
  // shell painted but the labels collapsed to nothing. Web CSS sizing
  // includes text content in max-content width, which masked the bug in
  // dev. flexShrink + minWidth 0 keep numberOfLines truncation working
  // once the pill hits the 244 cap.
  pillLabels: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0 },
  pillTitle: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
  pillSubtitle: {
    fontSize: 10.5,
    color: 'rgba(255,255,255,0.76)',
    marginTop: 1,
  },

  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,18,15,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  sheetTitle: { fontSize: 17, fontWeight: '800' },
  sheetScroll: { flexGrow: 0 },
  sheetContent: { paddingBottom: 18 },
  sheetIntro: { fontSize: 12.5, lineHeight: 18 },

  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  progressLabel: { fontSize: 12.5, fontWeight: '700' },
  progressPercent: { fontSize: 12.5, fontWeight: '800' },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 7,
  },
  progressFill: { height: '100%', borderRadius: 4 },

  stopCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 15,
    marginTop: 16,
  },
  stopKicker: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  stopTitle: { fontSize: 17, fontWeight: '800', marginTop: 5 },
  stopDest: { fontSize: 12.5, fontWeight: '700', marginTop: 4 },
  stopDesc: { fontSize: 12.5, lineHeight: 18, marginTop: 5 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 42,
    borderRadius: 12,
    marginTop: 14,
    paddingHorizontal: 14,
  },
  primaryBtnText: { fontSize: 14.5, fontWeight: '700' },
  // Small secondary link under "Yes, I tried it" so the feature stays
  // reachable while the step is in progress.
  openAgainLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 34,
    marginTop: 6,
  },
  openAgainText: { fontSize: 13, fontWeight: '700' },
  // Warning-colored line on gated stops naming the action that unlocks
  // them ("To unlock: Submit the tracer study").
  unlockHint: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 9,
    textAlign: 'center',
  },
  // Pulsing glow ring drawn over the gated stop's real action button
  // (trial gold, matching the pill chevron). Transparent fill so the
  // label underneath stays readable; opacity is animated by the pill.
  highlightRing: {
    position: 'absolute',
    borderRadius: 12,
    borderWidth: 3,
    borderColor: '#D4BD40',
    backgroundColor: 'transparent',
    shadowColor: '#D4BD40',
    shadowOpacity: 0.95,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  statusRow: { flexDirection: 'row', gap: 8, marginTop: 9 },
  statusBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  statusBtnText: { fontSize: 13, fontWeight: '600' },

  checklistTitle: { fontSize: 15, fontWeight: '800', marginTop: 20, marginBottom: 9 },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 54,
    padding: 10,
    marginBottom: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  checkIndex: {
    width: 18,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    flexShrink: 0,
  },
  checkLabels: { flex: 1, minWidth: 0 },
  checkTitle: { fontSize: 13, fontWeight: '700' },
  checkStatus: { fontSize: 10.5, fontWeight: '700', marginTop: 2 },

  completeCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    marginTop: 12,
    alignItems: 'center',
  },
  completeTitle: { fontSize: 16, fontWeight: '800', marginTop: 7 },
  completeCode: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
    textAlign: 'center',
  },
  completeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 42,
    borderRadius: 12,
    marginTop: 12,
    paddingHorizontal: 16,
    alignSelf: 'stretch',
  },

  footerNote: {
    fontSize: 11.5,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 16,
  },
  resetRow: { alignItems: 'center', marginTop: 4 },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 10,
  },
  resetText: { fontSize: 12.5, fontWeight: '600' },
});

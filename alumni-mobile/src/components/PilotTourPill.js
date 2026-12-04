// src/components/PilotTourPill.js
//
// Mobile counterpart of alumni-admin/src/components/PilotTourPill.jsx:
// same gating (build flag), status model, participant code and feedback
// flow — but progress lives in AsyncStorage keyed by the signed-in student,
// and stops navigate through the shared navigation ref instead of the
// admin router. Rendered by AppNavigator OUTSIDE the navigation container,
// so it must not use useNavigation().
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
  Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CheckCircle2,
  Circle,
  ChevronRight,
  ExternalLink,
  Map,
  MinusCircle,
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

  function openTour() {
    const current = progress || blankProgress();
    if (!current.startedAt) {
      commitProgress({ ...current, startedAt: new Date().toISOString() });
    }
    setSelectedKey(suggestedStep?.key || null);
    setSheetOpen(true);
  }

  // The pill's arrow: jump straight to the stop the pill advertises (the
  // subtitle and this label both come from selectedStep) without opening
  // the sheet. Records a visit (in_progress) exactly like "Try this
  // feature" — Tried/Skip/N/A stay deliberate taps in the sheet, so the
  // percentage reflects confirmed reviews rather than mere navigation.
  function quickGo() {
    openFeature(selectedStep);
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

  if (!eligible || !progress || !selectedStep) return null;

  const pillTitle = allComplete ? 'Tour complete' : `Trial Tour ${completedCount}/${steps.length}`;
  const pillSubtitle = allComplete
    ? 'Give feedback'
    : `Next: ${selectedStep.external ? 'Feedback form' : selectedStep.destination}`;
  const progressPercent = steps.length
    ? Math.round((completedCount / steps.length) * 100)
    : 0;

  const statusColor = (status) => {
    if (status === 'tried') return c.success;
    if (status === 'in_progress') return c.info;
    if (status === 'skipped' || status === 'not_applicable') return c.warning;
    return c.textMuted;
  };

  return (
    <>
      <View style={styles.pill}>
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
        {/* Quick jump to the next stop — same visit tracking as the
            sheet's "Try this feature"; the sheet stays one tap away. */}
        <TouchableOpacity
          style={styles.pillGo}
          onPress={quickGo}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={
            selectedStep.external
              ? 'Open feedback form'
              : `Go to next stop: ${selectedStep.destination}`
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

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: c.primary }]}
                  onPress={() => openFeature(selectedStep)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                >
                  {selectedStep.external ? (
                    <ExternalLink size={16} color={c.onPrimary} />
                  ) : (
                    <Play size={16} color={c.onPrimary} />
                  )}
                  <Text style={[styles.primaryBtnText, { color: c.onPrimary }]}>
                    {selectedStep.external
                      ? 'Open feedback form'
                      : TERMINAL_TOUR_STATUSES.has(selectedStatus)
                        ? 'Open feature again'
                        : 'Try this feature'}
                  </Text>
                </TouchableOpacity>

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
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  // Floating pill — sits ABOVE the tab bar (bottom must clear ~56px of
  // bar or the pill covers the rightmost Profile tab).
  pill: {
    position: 'absolute',
    right: 16,
    bottom: 76,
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
  pillLabels: { flex: 1, minWidth: 0 },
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

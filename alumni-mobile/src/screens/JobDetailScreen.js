// src/screens/JobDetailScreen.js
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Switch,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import apiClient from '../api/client';
import { alert as appAlert } from '../components/AppAlert';
import AppHeader from '../components/AppHeader';
import AppBackground from '../components/AppBackground';
import LoadError, { errorMessage } from '../components/LoadError';
import { formatSalary, deadlineInfo } from '../utils/jobs';
import { useTheme } from '../theme/ThemeContext';
import PrimaryButton from '../components/ui/PrimaryButton';
import Skeleton from '../components/ui/Skeleton';

export default function JobDetailScreen({ route, navigation }) {
  const { jobId } = route.params;
  const { theme } = useTheme();
  const c = theme.colors;
  const [job, setJob] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [attachResume, setAttachResume] = useState(true);
  const [myApplication, setMyApplication] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [applyError, setApplyError] = useState(null);
  const [hasResume, setHasResume] = useState(null);

  async function handleRefresh() {
    setIsRefreshing(true);
    await fetchJob();
    setIsRefreshing(false);
  }

  async function fetchJob() {
    try {
      setNotFound(false);
      setLoadError(null);
      const res = await apiClient.get(`/Jobs/${jobId}`);
      setJob(res.data);

      if (res.data.hasApplied) {
        const appsRes = await apiClient.get('/Jobs/my-applications');
        const match = (appsRes.data || []).find((a) => a.jobId === res.data.id);
        setMyApplication(match || null);
      } else {
        setMyApplication(null);
      }
    } catch (err) {
      if (err.response?.status === 404) {
        setNotFound(true);
      } else {
        setLoadError(err);
      }
    }
  }

  useFocusEffect(
    useCallback(() => {
      setIsLoading(true);
      fetchJob().finally(() => setIsLoading(false));
      apiClient
        .get('/Resume/active')
        .then(() => setHasResume(true))
        .catch(() => setHasResume(false));
    }, [jobId])
  );

  function confirmApply() {
    const resumeNote = attachResume
      ? 'Your resume will be attached to this application.'
      : 'You are applying WITHOUT your resume attached.';

    appAlert(
      'Confirm Application',
      `Apply to ${job.jobTitle} at ${job.company}?\n\n${resumeNote}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Apply', onPress: handleApply },
      ]
    );
  }

  async function handleApply() {
    setIsApplying(true);
    try {
      await apiClient.post(`/Jobs/${jobId}/apply`, { attachResume });
      setApplyError(null);
      await fetchJob();
      appAlert('Applied', 'Your application has been submitted.');
    } catch (err) {
      setApplyError(errorMessage(err, 'Could not submit application.'));
    } finally {
      setIsApplying(false);
    }
  }

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
      <AppBackground />
      <AppHeader title="Job Details" navigation={navigation} showBack />
      <ScrollView
        style={[styles.container, { backgroundColor: 'transparent' }]}
        contentContainerStyle={styles.content}
      >
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Skeleton width="70%" height={19} style={{ marginBottom: 8 }} />
          <Skeleton width="50%" height={14} style={{ marginBottom: 8 }} />
          <Skeleton width="60%" height={15} style={{ marginBottom: 10 }} />
          <View style={styles.skeletonTags}>
            <Skeleton width={80} height={22} borderRadius={999} />
            <Skeleton width={70} height={22} borderRadius={999} />
          </View>
        </View>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Skeleton width="40%" height={14} style={{ marginBottom: 8 }} />
          <Skeleton width="100%" height={13} style={{ marginBottom: 6 }} />
          <Skeleton width="100%" height={13} style={{ marginBottom: 6 }} />
          <Skeleton width="80%" height={13} />
        </View>
      </ScrollView>
      </SafeAreaView>
    );
  }

  if (!job) {
    if (loadError) {
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
        <AppBackground />
        <AppHeader title="Job Details" navigation={navigation} showBack />
        <LoadError
          error={loadError}
          message="Couldn't load this job. Check your connection and try again."
          onRetry={() => {
            setIsLoading(true);
            fetchJob().finally(() => setIsLoading(false));
          }}
          style={{ flex: 1 }}
        />
        </SafeAreaView>
      );
    }
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
      <AppBackground />
      <AppHeader title="Job Details" navigation={navigation} showBack />
      <View style={[styles.centered, { backgroundColor: 'transparent' }]}>
        <Text style={[styles.notFoundTitle, { color: c.text }]}>No longer available</Text>
        <Text style={[styles.notFoundText, { color: c.textMuted }]}>
          This job may have been removed by an admin.
        </Text>
        <TouchableOpacity
          style={[styles.goBackButton, { borderColor: c.border }]}
          onPress={() => navigation.goBack()}
        >
          <Text style={[styles.goBackText, { color: c.primary }]}>Go Back</Text>
        </TouchableOpacity>
      </View>
      </SafeAreaView>
    );
  }

  const salary = formatSalary(job.salaryMin, job.salaryMax);
  const deadline = deadlineInfo(job.deadline);
  const isClosed = job.deadline && new Date(job.deadline) < new Date();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
    <AppBackground />
    <AppHeader title="Job Details" navigation={navigation} showBack />
    <ScrollView
      style={[styles.container, { backgroundColor: 'transparent' }]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={handleRefresh}
          colors={[c.primary]}
          tintColor={c.primary}
        />
      }
    >
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text style={[styles.title, { color: c.text }]}>{job.jobTitle}</Text>
        <Text style={[styles.company, { color: c.text }]}>
          {job.company}
          {job.location ? (
            <Text style={{ color: c.textMuted }}> • {job.location}</Text>
          ) : null}
        </Text>
        {salary && (
          <Text style={[styles.salary, { color: c.primary }]}>{salary}</Text>
        )}
        <View style={styles.tagRow}>
          {job.employmentType ? (
            <View style={[styles.tag, { backgroundColor: c.surfaceAlt }]}>
              <Text style={[styles.tagText, { color: c.textMuted }]}>
                {job.employmentType}
              </Text>
            </View>
          ) : null}
          {job.industry ? (
            <View style={[styles.tag, { backgroundColor: c.surfaceAlt }]}>
              <Text style={[styles.tagText, { color: c.textMuted }]}>
                {job.industry}
              </Text>
            </View>
          ) : null}
          {deadline ? (
            <View
              style={[
                styles.tag,
                deadline.urgent
                  ? { backgroundColor: c.tintDanger }
                  : { backgroundColor: c.surfaceAlt },
              ]}
            >
              <Text
                style={[
                  styles.tagText,
                  { color: deadline.urgent ? c.danger : c.textMuted },
                ]}
              >
                {deadline.text}
              </Text>
            </View>
          ) : null}
          {isClosed ? (
            <View style={[styles.tag, { backgroundColor: c.tintDanger }]}>
              <Text style={[styles.tagText, { color: c.danger }]}>Closed</Text>
            </View>
          ) : null}
        </View>
      </View>

      {hasResume === false && (
        <TouchableOpacity
          style={[styles.banner, { backgroundColor: c.surfaceAlt, borderColor: c.border }]}
          onPress={() => navigation.navigate('ProfileTab', { screen: 'Resume' })}
        >
          <Text style={[styles.bannerTitle, { color: c.text }]}>
            No resume yet? Generate an ATS CV in one tap.
          </Text>
          <Text style={[styles.bannerSub, { color: c.primary }]}>
            Go to Resume →
          </Text>
        </TouchableOpacity>
      )}

      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>Description</Text>
        <Text style={[styles.description, { color: c.text }]}>{job.description}</Text>
      </View>

      {job.hasApplied ? (
        <View style={[styles.statusCard, { backgroundColor: c.primaryTint }]}>
          <Text style={[styles.statusText, { color: c.primary }]}>
            You applied to this job.
            {myApplication ? ` Status: ${myApplication.status}` : ''}
          </Text>
        </View>
      ) : job.isActive && !(job.deadline && new Date(job.deadline) < new Date()) ? (
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.switchRow}>
            <Text style={[styles.label, { color: c.text }]}>Attach my resume</Text>
            <Switch value={attachResume} onValueChange={setAttachResume} />
          </View>
          <PrimaryButton
            title="Apply Now"
            onPress={confirmApply}
            disabled={isApplying}
            loading={isApplying}
            style={styles.applyButton}
          />
          {applyError && (
            <Text style={[styles.applyError, { color: c.danger }]}>{applyError}</Text>
          )}
        </View>
      ) : (
        <View style={[styles.statusCard, { backgroundColor: c.primaryTint }]}>
          <Text style={[styles.statusText, { color: c.primary }]}>
            This job is no longer accepting applications.
          </Text>
        </View>
      )}
    </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 24 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  notFoundTitle: { fontSize: 17, fontWeight: '700', marginBottom: 8 },
  notFoundText: { fontSize: 13, textAlign: 'center', marginBottom: 16 },
  goBackButton: {
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderWidth: 1,
    borderRadius: 8,
  },
  goBackText: { fontSize: 14, fontWeight: '600' },
  card: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    marginBottom: 12,
  },
  skeletonTags: {
    flexDirection: 'row',
    gap: 6,
  },
  title: { fontSize: 19, fontWeight: '800', lineHeight: 24 },
  company: { fontSize: 14, marginTop: 2 },
  salary: { fontSize: 18, fontWeight: '800', marginTop: 8 },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },
  tag: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  tagText: { fontSize: 11, fontWeight: '600' },
  meta: { fontSize: 12, marginBottom: 4 },
  sectionTitle: { fontSize: 14, fontWeight: '600', marginBottom: 6 },
  banner: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  bannerTitle: { fontSize: 13, fontWeight: '600', marginBottom: 4 },
  bannerSub: { fontSize: 13, fontWeight: '600' },
  description: { fontSize: 13, lineHeight: 20 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  label: { fontSize: 13 },
  applyButton: {
    marginTop: 4,
  },
  applyError: { fontSize: 12, textAlign: 'center', marginTop: 8 },
  statusCard: {
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
  },
  statusText: { fontSize: 14, textAlign: 'center' },
});

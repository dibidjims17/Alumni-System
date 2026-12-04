// src/screens/ProfileScreen.js
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import RNBlobUtil from 'react-native-blob-util';
import apiClient from '../api/client';
import { API_BASE_URL, TRIAL_MODE } from '../config';
import { Camera, LogOut } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import ProfileCompleteness, { computeCompleteness } from '../components/ProfileCompleteness';
import AppHeader from '../components/AppHeader';
import AppBackground from '../components/AppBackground';
import LoadError from '../components/LoadError';
import Skeleton from '../components/ui/Skeleton';
import { alert as appAlert } from '../components/AppAlert';

const SERVER_ROOT = API_BASE_URL.replace('/api', '');
const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

function formatDateRange(start, end, isCurrent) {
  const s = start ? start.split('T')[0] : '—';
  if (isCurrent || !end) return `${s} – Present`;
  return `${s} – ${end.split('T')[0]}`;
}

export default function ProfileScreen({ navigation }) {
  const { theme } = useTheme();
  const { student, logout } = useAuth();
  const c = theme.colors;

  function confirmSignOut() {
    appAlert('Sign out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: logout },
    ]);
  }

  // Hidden sign-in path for the trial build: guests are already signed in,
  // so reaching the login screen means ending this session first.
  function confirmSignInPath() {
    appAlert(
      'Sign in with a real account',
      'This ends the trial guest session on this device and opens the sign-in screen.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', onPress: logout },
      ]
    );
  }

  const [profile, setProfile] = useState(null);
  const [jobPreferences, setJobPreferences] = useState(null);
  const [activeResume, setActiveResume] = useState(null);
  const [careerRecord, setCareerRecord] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isUpdatingPicture, setIsUpdatingPicture] = useState(false);
  const [loadError, setLoadError] = useState(null);

  async function fetchProfile() {
    try {
      const res = await apiClient.get('/Profile');
      setProfile(res.data);
      setLoadError(null);
    } catch (err) {
      // Surfaced as an inline error state with a Retry button instead of a popup.
      setLoadError(err);
    }
  }

  async function fetchJobPreferences() {
    try {
      const res = await apiClient.get('/Profile/job-preferences');
      if (res.data && !res.data.message) {
        setJobPreferences(res.data);
      } else {
        setJobPreferences(null);
      }
    } catch (err) {
      // Job preferences are optional — never block profile loading
    }
  }

  async function fetchResumeStatus() {
    try {
      const res = await apiClient.get('/Resume/active');
      setActiveResume(res.data);
    } catch (err) {
      setActiveResume(null);
    }
  }

  async function fetchCareerRecord() {
    try {
      const res = await apiClient.get('/Career/my-record');
      setCareerRecord(res.data || null);
    } catch (err) {
      // Optional — never block profile loading
      setCareerRecord(null);
    }
  }

  function loadAll() {
    setIsLoading(true);
    return Promise.all([
      fetchProfile(),
      fetchJobPreferences(),
      fetchResumeStatus(),
      fetchCareerRecord(),
    ]).finally(() => setIsLoading(false));
  }

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [])
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await Promise.all([
      fetchProfile(),
      fetchJobPreferences(),
      fetchResumeStatus(),
      fetchCareerRecord(),
    ]);
    setIsRefreshing(false);
  }

  async function handleChangePicture() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'image/*',
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;

      const file = result.assets[0];
      const looksLikeImage =
        file.mimeType?.startsWith('image/') ||
        /\.(jpe?g|png|gif|webp|bmp)$/i.test(file.name || '');
      if (!looksLikeImage) {
        appAlert('Invalid file', 'Please choose an image file.');
        return;
      }
      if (file.size && file.size > MAX_PICTURE_BYTES) {
        appAlert('File too large', 'Profile picture must be 5MB or smaller.');
        return;
      }

      setIsUpdatingPicture(true);
      await apiClient.uploadFile(
        '/Profile/picture',
        file.uri,
        file.name,
        file.mimeType || 'image/jpeg'
      );
      await fetchProfile();
    } catch (err) {
      const message = err.response?.data?.message || 'Could not upload profile picture.';
      appAlert('Error', message);
    } finally {
      setIsUpdatingPicture(false);
    }
  }

  function confirmRemovePicture() {
    appAlert('Remove photo', 'Remove your profile picture and go back to the default?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: handleRemovePicture },
    ]);
  }

  async function handleRemovePicture() {
    setIsUpdatingPicture(true);
    try {
      await apiClient.delete('/Profile/picture');
      await fetchProfile();
    } catch (err) {
      const message = err.response?.data?.message || 'Could not remove profile picture.';
      appAlert('Error', message);
    } finally {
      setIsUpdatingPicture(false);
    }
  }

  // Save the active resume PDF onto the device (Downloads folder on
  // Android via the system Download Manager; app documents on iOS).
  async function handleDownloadResume() {
    if (!activeResume) return;
    setIsDownloading(true);
    try {
      const token = await AsyncStorage.getItem('authToken');
      const url = `${API_BASE_URL}/Resume/${activeResume.id}/download`;
      const fileName = activeResume.fileName || 'resume.pdf';
      if (Platform.OS === 'web') {
        // Browsers save through an anchor pointing at a blob URL.
        const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error('Could not download resume.');
        const href = URL.createObjectURL(await res.blob());
        const anchor = document.createElement('a');
        anchor.href = href;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(href), 1000);
        appAlert('Downloaded', `${fileName} saved to your downloads.`);
      } else if (Platform.OS === 'android') {
        await RNBlobUtil.config({
          fileCache: false,
          addAndroidDownloads: {
            useDownloadManager: true,
            notification: true,
            mime: 'application/pdf',
            title: fileName,
            description: 'Reunio resume download',
            path: `${RNBlobUtil.fs.dirs.DownloadDir}/${fileName}`,
          },
        }).fetch('GET', url, { Authorization: `Bearer ${token}` });
        appAlert('Downloaded', `${fileName} saved to Downloads.`);
      } else {
        const dest = `${RNBlobUtil.fs.dirs.DocumentDir}/${fileName}`;
        const res = await RNBlobUtil.fetch('GET', url, { Authorization: `Bearer ${token}` });
        await RNBlobUtil.fs.writeFile(dest, res.base64(), 'base64');
        appAlert('Downloaded', `${fileName} saved to app documents.`);
      }
    } catch (err) {
      appAlert('Error', 'Could not download resume. Check your connection and try again.');
    } finally {
      setIsDownloading(false);
    }
  }

  if (loadError && !isLoading && !profile) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: 'transparent' }]} edges={['top']}>
        <AppBackground />
        <AppHeader title="Profile" navigation={navigation} />
        <LoadError
          error={loadError}
          message="Couldn't load your profile. Check your connection and try again."
          onRetry={loadAll}
          style={{ flex: 1 }}
        />
      </SafeAreaView>
    );
  }

  if (isLoading || !profile) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: 'transparent' }]} edges={['top']}>
        <AppBackground />
        <AppHeader title="Profile" navigation={navigation} />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Skeleton width={104} height={104} borderRadius={52} style={styles.skeletonAvatar} />
          <Skeleton width="50%" height={21} style={styles.skeletonCenter} />
          <Skeleton width="35%" height={13} style={[styles.skeletonCenter, { marginTop: 6 }]} />
          <View style={[styles.skeletonCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Skeleton width="45%" height={14} style={{ marginBottom: 10 }} />
            <Skeleton width="100%" height={13} style={{ marginBottom: 6 }} />
            <Skeleton width="80%" height={13} />
          </View>
          <View style={[styles.skeletonCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Skeleton width="35%" height={14} style={{ marginBottom: 10 }} />
            <Skeleton width="100%" height={13} style={{ marginBottom: 6 }} />
            <Skeleton width="90%" height={13} />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const workList = profile.workExperiences || [];
  const eduList = profile.educations || [];
  const skillList = profile.skills || [];
  const { percent } = computeCompleteness(
    profile,
    jobPreferences,
    !!activeResume,
    careerRecord?.status === 'Approved'
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: 'transparent' }]} edges={['top', 'left', 'right']}>
      <AppBackground />
      <AppHeader title="Profile" navigation={navigation} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            colors={[c.primary]}
            tintColor={c.primary}
          />
        }
      >
        {/* ── Identity header ─────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.avatarPickerWrap}>
            <TouchableOpacity
              style={styles.avatarTouch}
              onPress={handleChangePicture}
              disabled={isUpdatingPicture}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Choose a profile picture"
            >
              <Image
                source={
                  profile.profilePictureUrl
                    ? { uri: `${SERVER_ROOT}/${profile.profilePictureUrl}` }
                    : require('../../assets/defaultPFP.png')
                }
                style={styles.avatar}
              />
              <View
                style={[
                  styles.photoBadge,
                  { backgroundColor: c.primary, borderColor: c.surface },
                ]}
              >
                {isUpdatingPicture ? (
                  <ActivityIndicator size="small" color={c.onPrimary} />
                ) : (
                  <Camera size={15} color={c.onPrimary} />
                )}
              </View>
            </TouchableOpacity>
            <Text style={[styles.photoHint, { color: c.textMuted }]}>
              {isUpdatingPicture ? 'Updating photo...' : 'Tap photo to choose or replace'}
            </Text>
          </View>
          {profile.profilePictureUrl ? (
            <TouchableOpacity onPress={confirmRemovePicture} disabled={isUpdatingPicture}>
              <Text style={[styles.removePhotoText, { color: c.primary }]}>Remove photo</Text>
            </TouchableOpacity>
          ) : null}

          <Text style={[styles.name, { color: c.text }]}>{profile.fullName}</Text>
          <Text style={[styles.subtext, { color: c.textMuted }]}>
            {profile.studentNumber} · {profile.program}
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('YearCorrection')}
            accessibilityLabel="Request year level correction"
          >
            <Text style={[styles.yearLine, { color: c.primary }]}>
              Year level: {student?.schoolYear || '—'} — wrong? Request a correction
            </Text>
          </TouchableOpacity>
          {profile.headline ? (
            <Text style={[styles.headline, { color: c.text }]}>{profile.headline}</Text>
          ) : null}

          <ProfileCompleteness
            profile={profile}
            jobPreferences={jobPreferences}
            hasResume={!!activeResume}
            hasCareerProof={careerRecord?.status === 'Approved'}
            navigation={navigation}
          />
          {percent < 100 ? (
            <TouchableOpacity
              style={[styles.wizardButton, { backgroundColor: c.primary }]}
              onPress={() => navigation.navigate('ProfileWizard')}
            >
              <Text style={[styles.wizardButtonText, { color: c.onPrimary }]}>
                Complete your profile step by step
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* ── About ───────────────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeader, { color: c.text }]}>About</Text>
            <TouchableOpacity onPress={() => navigation.navigate('EditProfile', { profile })}>
              <Text style={[styles.editLink, { color: c.primary }]}>Edit</Text>
            </TouchableOpacity>
          </View>
          <InfoRow label="Bio" value={profile.bio} c={c} />
          <InfoRow label="Location" value={profile.location} c={c} />
          <InfoRow label="Phone" value={profile.phone} c={c} />
          <InfoRow label="LinkedIn" value={profile.linkedInUrl} c={c} />
          <InfoRow label="Address" value={profile.address} c={c} />
          <InfoRow
            label="Birthday"
            value={profile.dateOfBirth ? profile.dateOfBirth.split('T')[0] : ''}
            c={c}
          />
        </View>

        {/* ── Work experience ─────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeader, { color: c.text }]}>
              Work Experience{workList.length > 0 ? ` (${workList.length})` : ''}
            </Text>
            <TouchableOpacity onPress={() => navigation.navigate('EditWorkExperience', {})}>
              <Text style={[styles.editLink, { color: c.primary }]}>+ Add</Text>
            </TouchableOpacity>
          </View>
          {workList.length === 0 ? (
            <EmptyNote c={c} text="No work experience yet — tap + Add." />
          ) : (
            workList.map((w) => (
              <TouchableOpacity
                key={w.id}
                style={[styles.entry, { borderTopColor: c.border }]}
                onPress={() => navigation.navigate('EditWorkExperience', { workExperience: w })}
              >
                <Text style={[styles.entryTitle, { color: c.text }]}>{w.jobTitle}</Text>
                <Text style={[styles.entrySub, { color: c.textMuted }]}>
                  {w.company}{w.location ? ` · ${w.location}` : ''}
                </Text>
                <Text style={[styles.entryMeta, { color: c.textMuted }]}>
                  {formatDateRange(w.startDate, w.endDate, w.isCurrentJob)}
                </Text>
                {w.description ? (
                  <Text style={[styles.entryDesc, { color: c.text }]} numberOfLines={3}>
                    {w.description}
                  </Text>
                ) : null}
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* ── Education ───────────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeader, { color: c.text }]}>
              Education{eduList.length > 0 ? ` (${eduList.length})` : ''}
            </Text>
            <TouchableOpacity onPress={() => navigation.navigate('EditEducation', {})}>
              <Text style={[styles.editLink, { color: c.primary }]}>+ Add</Text>
            </TouchableOpacity>
          </View>
          {eduList.length === 0 ? (
            <EmptyNote c={c} text="No education yet — tap + Add." />
          ) : (
            eduList.map((e) => (
              <TouchableOpacity
                key={e.id}
                style={[styles.entry, { borderTopColor: c.border }]}
                onPress={() => navigation.navigate('EditEducation', { education: e })}
              >
                <Text style={[styles.entryTitle, { color: c.text }]}>{e.degree}</Text>
                <Text style={[styles.entrySub, { color: c.textMuted }]}>
                  {e.school}{e.fieldOfStudy ? ` · ${e.fieldOfStudy}` : ''}
                </Text>
                <Text style={[styles.entryMeta, { color: c.textMuted }]}>
                  {e.startYear}{e.endYear ? ` – ${e.endYear}` : ' – Present'}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* ── Skills ──────────────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeader, { color: c.text }]}>
              Skills{skillList.length > 0 ? ` (${skillList.length})` : ''}
            </Text>
            <TouchableOpacity onPress={() => navigation.navigate('EditSkills', { skills: skillList })}>
              <Text style={[styles.editLink, { color: c.primary }]}>Edit</Text>
            </TouchableOpacity>
          </View>
          {skillList.length === 0 ? (
            <EmptyNote c={c} text="No skills yet — tap Edit to add some." />
          ) : (
            <View style={styles.chipRow}>
              {skillList.map((s, i) => (
                <View key={`${s}-${i}`} style={[styles.chip, { backgroundColor: c.surfaceAlt, borderColor: c.border }]}>
                  <Text style={[styles.chipText, { color: c.text }]}>{s}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* ── Job preferences ─────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeader, { color: c.text }]}>Job Preferences</Text>
            <TouchableOpacity onPress={() => navigation.navigate('JobPreferences')}>
              <Text style={[styles.editLink, { color: c.primary }]}>Edit</Text>
            </TouchableOpacity>
          </View>
          {jobPreferences ? (
            <>
              <InfoRow label="Preferred title" value={jobPreferences.preferredJobTitle} c={c} />
              <InfoRow label="Industry" value={jobPreferences.preferredIndustry} c={c} />
              <InfoRow label="Location" value={jobPreferences.preferredLocation} c={c} />
              <InfoRow
                label="Open to work"
                value={jobPreferences.isOpenToWork ? 'Yes' : 'No'}
                alwaysShow
                c={c}
              />
            </>
          ) : (
            <EmptyNote c={c} text="No job preferences set yet." />
          )}
        </View>

        {/* ── Resume ──────────────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeader, { color: c.text }]}>Résumé</Text>
            <TouchableOpacity onPress={() => navigation.navigate('Resume')}>
              <Text style={[styles.editLink, { color: c.primary }]}>Manage</Text>
            </TouchableOpacity>
          </View>
          {activeResume ? (
            <>
              <Text style={[styles.fieldValue, { color: c.text }]}>{activeResume.fileName}</Text>
              <TouchableOpacity
                style={[styles.downloadButton, { borderColor: c.border }]}
                onPress={handleDownloadResume}
                disabled={isDownloading}
              >
                <Text style={[styles.downloadButtonText, { color: c.primary }]}>
                  {isDownloading ? 'Downloading…' : '⬇ Download to device'}
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <EmptyNote c={c} text="No résumé yet — open Manage to generate or upload one." />
          )}
        </View>

        {/* ── Account ─────────────────────────────────────── */}
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[styles.sectionHeader, { color: c.text }]}>Documents &amp; Security</Text>
          <TouchableOpacity
            style={styles.accountRow}
            onPress={() => navigation.navigate('Documents')}
          >
            <Text style={[styles.accountRowText, { color: c.text }]}>My Documents</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.accountRow}
            onPress={() => navigation.navigate('ChangePassword')}
          >
            <Text style={[styles.accountRowText, { color: c.text }]}>Change Password</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.accountRow}
            onPress={() => navigation.navigate('TracerStudy')}
          >
            <Text style={[styles.accountRowText, { color: c.text }]}>Graduate Tracer Study (BETA)</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.signOutRow} onPress={confirmSignOut}>
            <LogOut size={15} color={c.danger} />
            <Text style={[styles.signOutText, { color: c.danger }]}>Sign Out</Text>
          </TouchableOpacity>
          {TRIAL_MODE ? (
            <TouchableOpacity
              style={styles.signInRow}
              onPress={confirmSignInPath}
              accessibilityRole="button"
            >
              <Text style={[styles.signInText, { color: c.textMuted }]}>
                Signing in with a real account? Sign out first
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({ label, value, alwaysShow, c }) {
  if (!alwaysShow && (!value || !String(value).trim())) return null;
  return (
    <View style={styles.infoRow}>
      <Text style={[styles.fieldLabel, { color: c.textMuted }]}>{label}</Text>
      <Text style={[styles.fieldValue, { color: c.text }]}>{value || 'Not set'}</Text>
    </View>
  );
}

function EmptyNote({ text, c }) {
  return <Text style={[styles.emptyNote, { color: c.textMuted }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  skeletonAvatar: { alignSelf: 'center', marginBottom: 12 },
  skeletonCenter: { alignSelf: 'center' },
  skeletonCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    marginTop: 14,
  },
  content: { padding: 16, paddingBottom: 40 },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginBottom: 12,
  },
  avatarPickerWrap: { alignItems: 'center', marginBottom: 6 },
  avatarTouch: { position: 'relative' },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignSelf: 'center',
    // Gold ring — portal avatar-chip accent (same in light & dark).
    borderWidth: 3,
    borderColor: '#D4BD40',
  },
  photoBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoHint: { fontSize: 11.5, marginTop: 7, textAlign: 'center' },
  removePhotoText: { fontSize: 12, textAlign: 'center', marginBottom: 10 },
  name: { fontSize: 21, fontWeight: '700', textAlign: 'center' },
  subtext: { fontSize: 13, marginTop: 2, textAlign: 'center' },
  yearLine: { fontSize: 12.5, marginTop: 6, textAlign: 'center', fontWeight: '600' },
  headline: { fontSize: 14, marginTop: 8, textAlign: 'center', fontStyle: 'italic' },
  wizardButton: {
    borderRadius: 12,
    padding: 13,
    alignItems: 'center',
    marginTop: 12,
  },
  wizardButtonText: { fontWeight: '700', fontSize: 14 },
  // Portal kicker: gold left bar + caps label.
  sectionHeader: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    paddingLeft: 9,
    borderLeftWidth: 3,
    borderLeftColor: '#D4BD40',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  editLink: { fontSize: 13, fontWeight: '700' },
  infoRow: { marginTop: 10 },
  fieldLabel: { fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.4 },
  fieldValue: { fontSize: 14, marginTop: 2 },
  emptyNote: { fontSize: 13, marginTop: 8, fontStyle: 'italic' },
  entry: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    marginTop: 6,
  },
  entryTitle: { fontSize: 15, fontWeight: '700' },
  entrySub: { fontSize: 13, marginTop: 2 },
  entryMeta: { fontSize: 12, marginTop: 2 },
  entryDesc: { fontSize: 13, marginTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  chip: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 8,
    marginBottom: 8,
  },
  chipText: { fontSize: 13, fontWeight: '600' },
  downloadButton: {
    marginTop: 10,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
  },
  downloadButtonText: { fontSize: 14, fontWeight: '700' },
  accountRow: { paddingVertical: 12 },
  accountRowText: { fontSize: 15, fontWeight: '600' },
  signOutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 6,
  },
  signOutText: { fontSize: 15, fontWeight: '700' },
  // Hidden path back to real accounts in the trial build — deliberately
  // low-key so testers read it as an escape hatch, not a feature.
  signInRow: { alignItems: 'center', paddingBottom: 4 },
  signInText: { fontSize: 12, textDecorationLine: 'underline' },
});

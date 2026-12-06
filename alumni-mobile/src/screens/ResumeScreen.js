// src/screens/ResumeScreen.js
import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  Platform,
  ScrollView,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import RNBlobUtil from 'react-native-blob-util';
import PdfPreview from '../components/PdfPreview';
import { Download, ExternalLink, Trash2 } from 'lucide-react-native';
import apiClient from '../api/client';
import Skeleton from '../components/ui/Skeleton';
import AppHeader from '../components/AppHeader';
import AppBackground from '../components/AppBackground';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import PrimaryButton from '../components/ui/PrimaryButton';
import UploadPickerCard from '../components/ui/UploadPickerCard';
import { API_BASE_URL, TRIAL_MODE } from '../config';
import { alert as appAlert } from '../components/AppAlert';
import { reportTourProof } from '../pilotTour/tourProof';
import { registerTourHighlight } from '../pilotTour/tourHighlight';
import KebabMenu from '../components/KebabMenu';
import { bundledFile } from '../utils/trialAssets';

const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5MB, matches backend rule

// Trial build: the bundled sample PDF the upload form comes pre-selected
// with, so a tester only has to tap Upload.
const SAMPLE_RESUME = require('../../assets/sample-resume.pdf');

export default function ResumeScreen({ navigation }) {
  const { student } = useAuth();
  const { theme } = useTheme();
  const c = theme.colors;
  const [activeResume, setActiveResume] = useState(null);
  const [localPdfPath, setLocalPdfPath] = useState(null);
  const [pendingResume, setPendingResume] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [uploadAction, setUploadAction] = useState(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Web preview blob URL: revoked when a new one replaces it.
  const previewUrlRef = React.useRef(null);

  function rememberPreviewUrl(url) {
    if (previewUrlRef.current && previewUrlRef.current !== url) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = url;
  }

  const isGraduate = student?.schoolYear === 'Graduate';
  const isUploading = uploadAction !== null;

  // Returns the active resume (or null) so the trial pre-fill below can
  // decide whether a sample file is still needed.
  async function fetchActiveResume() {
    try {
      const res = await apiClient.get('/Resume/active');
      setActiveResume(res.data);
      if (res.data) await downloadForViewing(res.data.id);
      return res.data || null;
    } catch (err) {
      setActiveResume(null);
      setLocalPdfPath(null);
      return null;
    }
  }

  async function downloadForViewing(resumeId) {
    setIsDownloading(true);
    try {
      const token = await AsyncStorage.getItem('authToken');
      const url = `${API_BASE_URL}/Resume/${resumeId}/download`;

      if (Platform.OS === 'web') {
        // Browsers can't write to disk: fetch the PDF into memory and keep
        // an object URL for the embedded preview.
        const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error('Could not download resume.');
        const objectUrl = URL.createObjectURL(await res.blob());
        rememberPreviewUrl(objectUrl);
        setLocalPdfPath(objectUrl);
        return;
      }

      const dest = `${RNBlobUtil.fs.dirs.CacheDir}/resume_${resumeId}.pdf`;
      const res = await RNBlobUtil.fetch('GET', url, {
        Authorization: `Bearer ${token}`,
      });

      const base64Data = res.base64();

      await RNBlobUtil.fs.writeFile(dest, base64Data, 'base64');

      setLocalPdfPath(dest);
    } catch (err) {
      setLocalPdfPath(null);
    } finally {
      setIsDownloading(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      if (!isGraduate) {
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      setPendingResume(null);
      (async () => {
        const active = await fetchActiveResume();
        // Trial build: pre-select the bundled sample PDF so the tester only
        // has to tap Upload. Never overrides a resume already on file.
        if (TRIAL_MODE && !active) {
          setPendingResume(
            bundledFile(SAMPLE_RESUME, 'sample-resume.pdf', 'application/pdf')
          );
        }
        setIsLoading(false);
      })();
    }, [isGraduate])
  );

  // Trial tour: while this screen is focused, expose the real action
  // button to the tour pill so it can draw the pulsing glow ring —
  // registered only on focus, so a backgrounded screen never rings.
  const uploadFillBtnRef = useRef(null);
  useFocusEffect(
    useCallback(() => registerTourHighlight('resume', uploadFillBtnRef), [])
  );

  // Trial build: open the bundled sample beside the app so the tester can
  // read exactly what they are about to submit as their own résumé. The
  // asset URL is public (no auth header needed) and works in a new tab.
  function handleViewSample() {
    const uri = pendingResume?.uri;
    if (!uri) return;
    if (Platform.OS === 'web') {
      window.open(uri, '_blank', 'noopener');
      return;
    }
    Linking.openURL(uri).catch(() =>
      appAlert('Could not open', 'The sample PDF could not be opened on this device.')
    );
  }

  // Save the active resume onto the device (Downloads via the system
  // Download Manager on Android; app documents on iOS).
  async function handleDownloadToDevice() {
    if (!activeResume || isDownloading) return;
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
        const { config, fs } = RNBlobUtil;
        await config({
          fileCache: false,
          addAndroidDownloads: {
            useDownloadManager: true,
            notification: true,
            mime: 'application/pdf',
            title: fileName,
            description: 'Reunio resume download',
            path: `${fs.dirs.DownloadDir}/${fileName}`,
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

  function confirmRemoveResume() {
    if (!activeResume) return;
    appAlert('Remove resume', `Delete "${activeResume.fileName}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: handleRemoveResume },
    ]);
  }

  async function handleRemoveResume() {
    try {
      await apiClient.delete(`/Resume/${activeResume.id}`);
      setActiveResume(null);
      setLocalPdfPath(null);
      appAlert('Removed', 'Your resume has been deleted.');
    } catch (err) {
      appAlert('Error', 'Could not delete resume. Please try again.');
    }
  }

  async function handleGenerate() {
    setIsGenerating(true);
    try {
      await apiClient.post('/Resume/generate');
      await fetchActiveResume();
      setPendingResume(null);
      appAlert('Generated', 'Your ATS-friendly CV is ready.');
    } catch (err) {
      const message =
        err.response?.data?.message ||
        'Could not generate CV. Complete your profile first.';
      appAlert('Error', message);
    } finally {
      setIsGenerating(false);
    }
  }

  async function pickPdf() {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });

    if (result.canceled) return null;

    const file = result.assets[0];
    const looksLikePdf =
      file.mimeType === 'application/pdf' || /\.pdf$/i.test(file.name || '');

    if (!looksLikePdf) {
      appAlert('Invalid file', 'Please choose a PDF document.');
      return null;
    }

    if (file.size && file.size > MAX_SIZE_BYTES) {
      appAlert('File too large', 'Resume must be 5MB or smaller.');
      return null;
    }

    return file;
  }

  async function handleChooseResume() {
    const file = await pickPdf();
    if (file) setPendingResume(file);
  }

  async function handlePickAndUpload() {
    const file = pendingResume;
    if (!file) return;

    setUploadAction('upload');
    try {
      await apiClient.uploadFile('/Resume/upload', file.uri, file.name, 'application/pdf');
      await fetchActiveResume();
      setPendingResume(null);
      appAlert('Uploaded', 'Your resume has been uploaded successfully.');
    } catch (err) {
      const message = err.response?.data?.message || 'Could not upload resume.';
      appAlert('Error', message);
    } finally {
      setUploadAction(null);
    }
  }

  async function handleUploadAndFill() {
    const file = pendingResume;
    if (!file) return;

    setUploadAction('fill');
    try {
      const res = await apiClient.uploadFile('/Resume/upload-fill', file.uri, file.name, 'application/pdf');
      await fetchActiveResume();
      setPendingResume(null);
      // Trial tour: the gated "Résumé" stop only unlocks on this real
      // Upload & Auto-fill success.
      reportTourProof('resume');
      const filled = res.data?.filled || {};
      const parts = [];
      if (filled.workAdded > 0) parts.push(`${filled.workAdded} work experience`);
      if (filled.educationAdded > 0) parts.push(`${filled.educationAdded} education`);
      if (filled.skillsAdded > 0) parts.push(`${filled.skillsAdded} skills`);
      if (filled.phoneSet) parts.push('phone number');
      if (filled.bioSet) parts.push('bio');
      if (filled.headlineSet) parts.push('headline');
      if (filled.contactSet) parts.push('contact info');
      appAlert(
        'Profile updated',
        parts.length > 0
          ? `Resume saved. Filled from your PDF: ${parts.join(', ')}. Review everything in Profile.`
          : 'Resume saved. Nothing new could be confidently read — your existing profile was left untouched.'
      );
    } catch (err) {
      const message = err.response?.data?.message || 'Could not process resume.';
      appAlert('Error', message);
    } finally {
      setUploadAction(null);
    }
  }

  if (!isGraduate) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
        <AppBackground />
        <AppHeader title="Résumé" navigation={navigation} showBack />
        <View style={[styles.centered, { backgroundColor: c.background }]}>
          <Text style={[styles.infoText, { color: c.textMuted }]}>
            Resume upload is available to graduates only.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
        <AppBackground />
        <AppHeader title="Résumé" navigation={navigation} showBack />
        <View style={[styles.container, { backgroundColor: 'transparent', padding: 16 }]}>
          <View style={[styles.skeletonCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Skeleton width="70%" height={15} style={{ marginBottom: 8 }} />
            <Skeleton width="45%" height={12} style={{ marginBottom: 12 }} />
            <Skeleton width="100%" height={220} borderRadius={8} />
          </View>
          <Skeleton width="100%" height={48} borderRadius={10} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
      <AppBackground />
      <AppHeader title="Résumé" navigation={navigation} showBack />
      <ScrollView
        style={[styles.container, { backgroundColor: 'transparent' }]}
        contentContainerStyle={styles.scrollContent}
      >
      {TRIAL_MODE && pendingResume?.isSample ? (
        <View
          style={[
            styles.sampleNote,
            { backgroundColor: c.tintInfo, borderColor: c.info },
          ]}
        >
          <Text style={[styles.sampleNoteText, { color: c.info }]}>
            <Text style={{ fontWeight: '800' }}>Sample data</Text> — a sample
            résumé is pre-selected for this trial. Tap Upload &amp; Auto-fill
            Profile to submit it, or choose your own PDF.
          </Text>
          <TouchableOpacity
            style={[styles.sampleViewBtn, { borderColor: c.info }]}
            onPress={handleViewSample}
            activeOpacity={0.8}
            accessibilityRole="button"
          >
            <ExternalLink size={14} color={c.info} />
            <Text style={[styles.sampleViewText, { color: c.info }]}>
              View sample PDF
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {activeResume ? (
        <>
          <Text style={[styles.fieldValue, { color: c.text }]}>{activeResume.fileName}</Text>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>
            {activeResume.source === 'Generated' ? 'Generated' : 'Uploaded'}{' '}
            {new Date(activeResume.uploadedAt).toLocaleDateString()}
          </Text>

          <View style={[styles.pdfContainer, { backgroundColor: c.surface, borderColor: c.border }]}>
            {isDownloading ? (
              <ActivityIndicator size="large" />
            ) : localPdfPath ? (
              <PdfPreview uri={localPdfPath} style={styles.pdf} />
            ) : (
              <Text style={[styles.infoText, { color: c.textMuted }]}>Could not load PDF preview.</Text>
            )}
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.actionButton, styles.downloadButton, { backgroundColor: c.primary }]}
              onPress={handleDownloadToDevice}
              disabled={isDownloading}
              activeOpacity={0.85}
            >
              {isDownloading ? (
                <ActivityIndicator color={c.onPrimary} />
              ) : (
                <>
                  <Download size={17} color={c.onPrimary} />
                  <Text style={[styles.actionButtonText, { color: c.onPrimary }]}>
                    Download to Device
                  </Text>
                </>
              )}
            </TouchableOpacity>
            <KebabMenu
              label="Résumé options"
              items={[
                { key: 'remove', label: 'Remove résumé', icon: Trash2, danger: true, onPress: confirmRemoveResume },
              ]}
            />
          </View>
        </>
      ) : (
        <Text style={[styles.fieldValue, { color: c.text }]}>No resume uploaded yet.</Text>
      )}

      <PrimaryButton
        title="Generate ATS CV from Profile"
        onPress={handleGenerate}
        loading={isGenerating}
        disabled={isUploading}
        style={{ marginTop: 8 }}
      />

      <Text style={[styles.uploadSectionTitle, { color: c.text }]}>Upload your own PDF</Text>
      <UploadPickerCard
        variant="document"
        fileName={pendingResume?.name || activeResume?.fileName || ''}
        selected={!!pendingResume}
        hasExisting={!!activeResume}
        statusText={
          pendingResume
            ? pendingResume.isSample
              ? 'Sample data — ready to upload'
              : 'Selected and ready to upload'
            : activeResume
              ? 'Current resume on file'
              : 'No PDF selected yet'
        }
        emptyText="Select a PDF resume"
        chooseText="Tap to choose a PDF"
        replaceText={
          pendingResume ? 'Tap to choose a different PDF' : 'Tap to choose a replacement'
        }
        helperText="PDF only, max 5 MB. Choose a file, then select how to upload it."
        busy={isUploading}
        disabled={isGenerating}
        onPress={handleChooseResume}
        onRemove={pendingResume ? () => setPendingResume(null) : undefined}
        style={{ marginTop: 8 }}
      />

      <PrimaryButton
        ref={uploadFillBtnRef}
        title="Upload & Auto-fill Profile"
        onPress={handleUploadAndFill}
        loading={uploadAction === 'fill'}
        disabled={!pendingResume || isUploading || isGenerating}
      />

      <PrimaryButton
        title={activeResume ? 'Replace Resume Only' : 'Upload Resume Only'}
        onPress={handlePickAndUpload}
        loading={uploadAction === 'upload'}
        disabled={!pendingResume || isUploading || isGenerating}
        style={{ marginTop: 8 }}
      />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 24 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },
  skeletonCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    marginBottom: 12,
  },
  fieldValue: { fontSize: 13 },
  fieldLabel: { fontSize: 11, marginTop: 4, marginBottom: 12 },
  sampleNote: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 11,
    marginBottom: 12,
  },
  sampleNoteText: { fontSize: 12.5, lineHeight: 18 },
  sampleViewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 9,
    paddingVertical: 7,
    marginTop: 9,
  },
  sampleViewText: { fontSize: 12.5, fontWeight: '700' },
  uploadSectionTitle: { fontSize: 14, fontWeight: '800', marginTop: 18 },
  pdfContainer: {
    height: 420,
    borderWidth: 1,
    borderRadius: 8,
    marginBottom: 12,
    overflow: 'hidden',
  },
  pdf: { flex: 1 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 4,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 13,
  },
  downloadButton: {},
  actionButtonText: { fontSize: 14, fontWeight: '700' },
  infoText: { fontSize: 13, textAlign: 'center' },
});

// src/screens/JobPreferencesScreen.js
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  Switch,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import apiClient from '../api/client';
import { alert as appAlert } from '../components/AppAlert';
import Skeleton from '../components/ui/Skeleton';
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard';
import DiscardDialog from '../components/DiscardDialog';
import { useTheme } from '../theme/ThemeContext';
import PrimaryButton from '../components/ui/PrimaryButton';
import AutocompleteInput from '../components/AutocompleteInput';
import AppBackground from '../components/AppBackground';
import LoadError, { errorMessage } from '../components/LoadError';

export default function JobPreferencesScreen({ navigation }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [preferredJobTitle, setPreferredJobTitle] = useState('');
  const [preferredIndustry, setPreferredIndustry] = useState('');
  const [preferredLocation, setPreferredLocation] = useState('');
  const [isOpenToWork, setIsOpenToWork] = useState(false);
  const [hasSetPreferencesBefore, setHasSetPreferencesBefore] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);

  const { markSaved, resetDirty, discardDialog } = useUnsavedChangesGuard(navigation, [
    preferredJobTitle, preferredIndustry, preferredLocation, isOpenToWork,
  ]);

  async function fetchPreferences() {
    try {
      const res = await apiClient.get('/Profile/job-preferences');
      if (res.data && !res.data.message) {
        setPreferredJobTitle(res.data.preferredJobTitle || '');
        setPreferredIndustry(res.data.preferredIndustry || '');
        setPreferredLocation(res.data.preferredLocation || '');
        setIsOpenToWork(!!res.data.isOpenToWork);
        setHasSetPreferencesBefore(true);
      } else {
        setHasSetPreferencesBefore(false);
      }
      setLoadError(null);
      resetDirty();
    } catch (err) {
      // No saved preferences yet returns 404 — that is not an error.
      if (err.response?.status === 404) {
        setHasSetPreferencesBefore(false);
        setLoadError(null);
        resetDirty();
      } else {
        setLoadError(err);
      }
    }
  }

  async function fetchSuggestions(term, type) {
    // apiClient.get only takes a path (no axios-style config), so the
    // params must be inlined — otherwise term/type were silently dropped
    // and the autocomplete returned unfiltered results.
    const res = await apiClient.get(
      `/Suggestions?term=${encodeURIComponent(term || '')}&type=${encodeURIComponent(type || '')}`
    );
    return res.data || [];
  }

  useFocusEffect(
    useCallback(() => {
      setIsLoading(true);
      fetchPreferences().finally(() => setIsLoading(false));
    }, [])
  );

  async function handleSave() {
    setIsSubmitting(true);
    try {
      await apiClient.put('/Profile/job-preferences', {
        preferredJobTitle,
        preferredIndustry,
        preferredLocation,
        isOpenToWork,
      });
      markSaved();
      setHasSetPreferencesBefore(true);
      setSaveError(null);
      appAlert('Saved', 'Job preferences updated.');
    } catch (err) {
      setSaveError(errorMessage(err, 'Could not save job preferences.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: 'transparent' }}>
        <AppBackground />
        <ScrollView
          style={[styles.container, { backgroundColor: 'transparent' }]}
          contentContainerStyle={{ padding: 16 }}
        >
          <View style={[styles.skeletonCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={{ marginBottom: 16 }}>
                <Skeleton width="35%" height={12} style={{ marginBottom: 8 }} />
                <Skeleton width="100%" height={44} borderRadius={8} />
              </View>
            ))}
            <Skeleton width="100%" height={48} borderRadius={10} />
          </View>
        </ScrollView>
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={{ flex: 1, backgroundColor: 'transparent' }}>
        <AppBackground />
        <LoadError
          error={loadError}
          message="Couldn't load job preferences. Check your connection and try again."
          onRetry={() => {
            setIsLoading(true);
            fetchPreferences().finally(() => setIsLoading(false));
          }}
          style={{ flex: 1 }}
        />
      </View>
    );
  }

  return (
    <>
      <DiscardDialog {...discardDialog} />
      <AppBackground />
      <ScrollView
        style={[styles.container, { backgroundColor: 'transparent' }]}
        contentContainerStyle={{ padding: 16 }}
        keyboardShouldPersistTaps="handled"
      >
      {!hasSetPreferencesBefore && (
        <Text style={[styles.noticeText, { color: c.textMuted }]}>
          You haven't set job preferences yet.
        </Text>
      )}

      <Text style={[styles.label, { color: c.textMuted }]}>Preferred Job Title</Text>
      <AutocompleteInput
        value={preferredJobTitle}
        onChangeText={setPreferredJobTitle}
        onSearch={fetchSuggestions}
        apiType="jobtitle"
        placeholder="e.g. Web Developer"
      />

      <Text style={[styles.label, { color: c.textMuted }]}>Preferred Industry</Text>
      <AutocompleteInput
        value={preferredIndustry}
        onChangeText={setPreferredIndustry}
        onSearch={fetchSuggestions}
        apiType="industry"
        placeholder="e.g. Information Technology"
      />

      <Text style={[styles.label, { color: c.textMuted }]}>Preferred Location</Text>
      <AutocompleteInput
        value={preferredLocation}
        onChangeText={setPreferredLocation}
        onSearch={fetchSuggestions}
        apiType="location"
        placeholder="e.g. Manila"
      />

      <View style={styles.switchRow}>
        <Text style={[styles.label, { color: c.text }]}>Open to Work</Text>
        <Switch
          value={isOpenToWork}
          onValueChange={setIsOpenToWork}
          trackColor={{ true: c.primary }}
        />
      </View>

      {saveError && (
        <Text style={[styles.saveError, { color: c.danger }]}>{saveError}</Text>
      )}
      <PrimaryButton
        title="Save"
        onPress={handleSave}
        loading={isSubmitting}
        style={{ marginTop: 24 }}
      />
    </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  skeletonCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  noticeText: { fontSize: 12, marginBottom: 12 },
  saveError: { fontSize: 13, textAlign: 'center', marginTop: 16 },
  label: { fontSize: 12, marginTop: 12, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
  },
});

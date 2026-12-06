// src/screens/EditSkillsScreen.js
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { alert as appAlert } from '../components/AppAlert';
import apiClient from '../api/client';
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard';
import DiscardDialog from '../components/DiscardDialog';
import AppBackground from '../components/AppBackground';
import { useTheme } from '../theme/ThemeContext';
import PrimaryButton from '../components/ui/PrimaryButton';
import AutocompleteInput from '../components/AutocompleteInput';

export default function EditSkillsScreen({ route, navigation }) {
  const { skills: initialSkills } = route.params;
  const { theme } = useTheme();
  const c = theme.colors;
  const [skills, setSkills] = useState(initialSkills || []);
  const [newSkill, setNewSkill] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { markSaved, discardDialog } = useUnsavedChangesGuard(navigation, [skills, newSkill]);

  function handleAddSkill() {
    const trimmed = newSkill.trim();
    if (!trimmed) return;
    // Avoid case-sensitive duplicates
    if (skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      appAlert('Already added', `"${trimmed}" is already in your skills list.`);
      return;
    }
    setSkills([...skills, trimmed]);
    setNewSkill('');
  }

  function handleRemoveSkill(skillToRemove) {
    setSkills(skills.filter((s) => s !== skillToRemove));
  }

  async function handleSave() {
    setIsSubmitting(true);
    try {
      await apiClient.put('/Profile/skills', skills);
      markSaved();
      navigation.goBack();
    } catch (err) {
      appAlert('Error', 'Could not save skills.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function fetchSkillSuggestions(term, type) {
    // apiClient.get only takes a path — inline the query string so the
    // term/type aren't silently dropped (same fix as JobPreferences).
    const res = await apiClient.get(
      `/Suggestions?term=${encodeURIComponent(term || '')}&type=${encodeURIComponent(type || '')}`
    );
    return res.data || [];
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <DiscardDialog {...discardDialog} />
      <AppBackground />
      <ScrollView
        style={[styles.container, { backgroundColor: 'transparent' }]}
        contentContainerStyle={{ padding: 16 }}
      >
        <Text style={[styles.label, { color: c.textMuted }]}>Add a skill</Text>
        <View style={styles.addRow}>
          <AutocompleteInput
            value={newSkill}
            onChangeText={setNewSkill}
            onSearch={fetchSkillSuggestions}
            apiType="skill"
            placeholder="e.g. React Native"
          />
          <TouchableOpacity
            style={[styles.addButton, { borderColor: c.primary }]}
            onPress={handleAddSkill}
          >
            <Text style={[styles.addButtonText, { color: c.primary }]}>Add</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.label, { color: c.textMuted }]}>Your skills</Text>
        {skills.length === 0 ? (
          <Text style={[styles.emptyText, { color: c.textMuted }]}>No skills added yet.</Text>
        ) : (
          <View style={styles.tagWrap}>
            {skills.map((skill) => (
              <View
                key={skill}
                style={[styles.tag, { backgroundColor: c.surface, borderColor: c.border }]}
              >
                <Text style={[styles.tagText, { color: c.text }]}>{skill}</Text>
                <TouchableOpacity onPress={() => handleRemoveSkill(skill)}>
                  <Text style={[styles.tagRemove, { color: c.danger }]}> x</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        <PrimaryButton
          title="Save"
          onPress={handleSave}
          loading={isSubmitting}
          style={{ marginTop: 24 }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  label: { fontSize: 12, marginTop: 12, marginBottom: 6 },
  addRow: { flexDirection: 'row' },
  addButton: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addButtonText: { fontSize: 14, fontWeight: '600' },
  tagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tagText: { fontSize: 13 },
  tagRemove: { fontSize: 13 },
  emptyText: { fontSize: 13 },
});

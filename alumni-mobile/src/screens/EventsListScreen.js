// src/screens/EventsListScreen.js
import React, { useState, useCallback, useRef } from 'react';
import { View, Text, Image, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import apiClient from '../api/client';
import { assetUrl } from '../utils/media';
import { useAuth } from '../context/AuthContext';
import SearchBar from '../components/SearchBar';
import SectionTabs from '../components/SectionTabs';
import AppHeader from '../components/AppHeader';
import AppBackground from '../components/AppBackground';
import LoadError, { errorMessage } from '../components/LoadError';
import Skeleton from '../components/ui/Skeleton';
import { useTheme } from '../theme/ThemeContext';
import useSectionSwipe from '../hooks/useSectionSwipe';
import SectionBodyTransition from '../components/SectionBodyTransition';

const COMMUNITY_TABS = [
  { key: 'News', label: 'News', screen: 'NewsList' },
  { key: 'Events', label: 'Events', screen: 'EventsList' },
  { key: 'Alumni', label: 'Alumni', screen: 'Directory' },
];

export default function EventsListScreen({ navigation, route }) {
  const { theme } = useTheme();
  const { student } = useAuth();
  const c = theme.colors;
  const tabs = student?.schoolYear === 'Graduate'
    ? COMMUNITY_TABS
    : COMMUNITY_TABS.filter((t) => t.screen !== 'Directory');
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [rsvpError, setRsvpError] = useState(null);
  const [search, setSearch] = useState('');
  // Focus callbacks are stable, so mirror search in a ref for silent refetches.
  const searchRef = useRef('');
  const hasLoadedRef = useRef(false);
  searchRef.current = search;
  const swipeHandlers = useSectionSwipe({
    items: tabs,
    active: 'EventsList',
    navigation,
  });

  async function loadEvents(activeSearch = '') {
    try {
      const query = activeSearch.trim()
        ? `/Events?page=1&search=${encodeURIComponent(activeSearch.trim())}`
        : '/Events?page=1';
      const res = await apiClient.get(query);
      setEvents(res.data.items || []);
      setLoadError(null);
    } catch (err) {
      // Inline state instead of a popup; silent refetches keep last good data.
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      if (hasLoadedRef.current) {
        // Refocus: refresh silently so search text and results persist.
        loadEvents(searchRef.current);
        return;
      }
      setLoading(true);
      loadEvents('').finally(() => {
        hasLoadedRef.current = true;
      });
    }, [])
  );

  async function toggleRsvp(event) {    if (togglingId) return;
    setTogglingId(event.id);
    try {
      const res = await apiClient.post(`/Events/${event.id}/rsvp`);
      const rsvped = res.data.rsvped;
      setRsvpError(null);
      setEvents((prev) =>
        prev.map((e) =>
          e.id === event.id
            ? {
                ...e,
                isRsvped: rsvped,
                attendeeCount: Math.max(0, (e.attendeeCount || 0) + (rsvped ? 1 : -1)),
              }
            : e
        )
      );
    } catch (err) {
      setRsvpError(errorMessage(err, 'Could not update RSVP.'));
    } finally {
      setTogglingId(null);
    }
  }

  function submitSearch() {
    setLoading(true);
    loadEvents(search);
  }

  function clearSearch() {
    setSearch('');
    setLoading(true);
    loadEvents('');
  }

  async function handleRefresh() {
    setIsRefreshing(true);
    await loadEvents(search);
    setIsRefreshing(false);
  }

  function renderItem({ item }) {
    const dateText = item.eventDate
      ? new Date(item.eventDate).toLocaleString()
      : '';
    const flyerUrl = assetUrl(item.imagePath);
    return (
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => navigation.navigate('EventDetail', { eventId: item.id })}
        >
          {flyerUrl && (
            <Image
              source={{ uri: flyerUrl }}
              style={[styles.flyer, { backgroundColor: c.surfaceAlt }]}
              resizeMode="cover"
            />
          )}
          <Text style={[styles.title, { color: c.text }]}>{item.title}</Text>
          <Text style={[styles.detail, { color: c.textMuted }]}>{dateText}</Text>
          <Text style={[styles.detail, { color: c.textMuted }]}>Location: {item.location}</Text>
          <Text style={[styles.description, { color: c.text }]} numberOfLines={3}>
            {item.description}
          </Text>
        </TouchableOpacity>
        <View style={styles.footer}>
          <Text style={[styles.count, { color: c.textMuted }]}>{item.attendeeCount || 0} going</Text>
          <TouchableOpacity
            style={[
              styles.rsvpButton,
              { borderColor: c.border },
              item.isRsvped && { backgroundColor: c.tintSuccess, borderColor: c.success },
            ]}
            onPress={() => toggleRsvp(item)}
            disabled={togglingId === item.id}
          >
            {togglingId === item.id ? (
              <ActivityIndicator size="small" color={c.primary} />
            ) : (
              <Text style={[styles.rsvpText, { color: item.isRsvped ? c.success : c.text }]}>
                {item.isRsvped ? 'Cancel RSVP' : "I'm Going"}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: 'transparent' }]}
      edges={['top', 'left', 'right']}
    >
      <AppBackground />
      <AppHeader title="Community" navigation={navigation} />
      <SectionTabs items={tabs} active="EventsList" navigation={navigation} />
      <SectionBodyTransition route={route} panHandlers={swipeHandlers}>
        <View style={styles.searchRow}>
          <SearchBar
            placeholder="Search events or locations"
            value={search}
            onChangeText={setSearch}
            onSubmit={submitSearch}
            onClear={clearSearch}
          />
        </View>
        {rsvpError && (
          <Text style={[styles.errorText, { color: c.danger }]}>{rsvpError}</Text>
        )}
        {loading ? (
          <View style={styles.skeletonList}>
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              style={[styles.skeletonCard, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <Skeleton width="60%" height={17} style={{ marginBottom: 8 }} />
              <Skeleton width="90%" height={12} style={{ marginBottom: 6 }} />
              <Skeleton width="70%" height={12} style={{ marginBottom: 10 }} />
              <View style={styles.skeletonFooter}>
                <Skeleton width={70} height={12} />
                <Skeleton width={90} height={28} borderRadius={4} />
              </View>
            </View>
          ))}
          </View>
        ) : loadError && events.length === 0 ? (
          <LoadError
            error={loadError}
            message="Couldn't load events. Check your connection and try again."
            onRetry={() => {
              setLoading(true);
              loadEvents(search);
            }}
            style={{ flex: 1 }}
          />
        ) : (
          <FlatList
          style={styles.list}
          data={events}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              colors={[c.primary]}
              tintColor={c.primary}
            />
          }
          ListEmptyComponent={
            <Text style={[styles.infoText, { color: c.textMuted }]}>
              {search.trim() ? 'No events match your search.' : 'No upcoming events.'}
            </Text>
          }
            />
          )}
      </SectionBodyTransition>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchRow: {
    margin: 16,
    marginBottom: 8,
  },
  list: { flex: 1 },
  skeletonList: {
    padding: 16,
  },
  skeletonCard: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 10,
  },
  skeletonFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },
  card: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 12,
  },
  title: { fontSize: 16, fontWeight: '700' },
  flyer: {
    width: '100%',
    height: 150,
    borderRadius: 8,
    marginBottom: 10,
  },
  detail: { fontSize: 12, marginTop: 4 },
  description: { fontSize: 13, marginTop: 8 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  count: { fontSize: 12, fontWeight: '600' },
  rsvpButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderWidth: 1,
  },
  rsvpText: { fontSize: 13 },
  infoText: { fontSize: 14, textAlign: 'center' },
  errorText: { fontSize: 13, textAlign: 'center', paddingHorizontal: 16, paddingBottom: 4 },
});

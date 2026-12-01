// src/screens/EventDetailScreen.js
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import apiClient from '../api/client';
import { assetUrl } from '../utils/media';
import AppHeader from '../components/AppHeader';
import AppBackground from '../components/AppBackground';
import LoadError, { errorMessage } from '../components/LoadError';
import ImageViewer from '../components/ImageViewer';
import Skeleton from '../components/ui/Skeleton';
import { useTheme } from '../theme/ThemeContext';

export default function EventDetailScreen({ route, navigation }) {
  const { eventId } = route.params;
  const { theme } = useTheme();
  const c = theme.colors;
  const [event, setEvent] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [rsvpError, setRsvpError] = useState(null);
  const [viewerImage, setViewerImage] = useState(null);
  const [imgRatio, setImgRatio] = useState(16 / 10);

  async function fetchEvent() {
    try {
      setNotFound(false);
      setLoadError(null);
      const res = await apiClient.get(`/Events/${eventId}`);
      setEvent(res.data);
      // Size the flyer to its real aspect ratio so a portrait poster is not
      // cropped down to a landscape strip.
      const url = assetUrl(res.data?.imagePath);
      if (url) {
        setImgRatio(16 / 10);
        Image.getSize(
          url,
          (w, h) => { if (w > 0 && h > 0) setImgRatio(w / h); },
          () => {}
        );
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
      fetchEvent().finally(() => setIsLoading(false));
    }, [eventId])
  );

  async function toggleRsvp() {
    if (isToggling || !event) return;
    setIsToggling(true);
    try {
      const res = await apiClient.post(`/Events/${event.id}/rsvp`);
      const rsvped = res.data.rsvped;
      setRsvpError(null);
      setEvent((prev) =>
        prev
          ? {
              ...prev,
              isRsvped: rsvped,
              attendeeCount: Math.max(0, (prev.attendeeCount || 0) + (rsvped ? 1 : -1)),
            }
          : prev
      );
    } catch (err) {
      setRsvpError(errorMessage(err, 'Could not update RSVP.'));
    } finally {
      setIsToggling(false);
    }
  }

  async function handleRefresh() {
    setIsRefreshing(true);
    await fetchEvent();
    setIsRefreshing(false);
  }

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
      <AppBackground />
      <AppHeader title="Event Details" navigation={navigation} showBack />
      <ScrollView
        style={[styles.container, { backgroundColor: 'transparent' }]}
        contentContainerStyle={styles.content}
      >
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Skeleton width="75%" height={20} style={{ marginBottom: 8 }} />
          <Skeleton width="55%" height={13} style={{ marginBottom: 6 }} />
          <Skeleton width="45%" height={13} />
        </View>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Skeleton width="40%" height={14} style={{ marginBottom: 8 }} />
          <Skeleton width="100%" height={13} style={{ marginBottom: 6 }} />
          <Skeleton width="100%" height={13} style={{ marginBottom: 6 }} />
          <Skeleton width="70%" height={13} />
        </View>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Skeleton width="30%" height={13} style={{ marginBottom: 12 }} />
          <Skeleton width="100%" height={44} borderRadius={8} />
        </View>
      </ScrollView>
      </SafeAreaView>
    );
  }

  if (!event) {
    if (loadError) {
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
        <AppBackground />
        <AppHeader title="Event Details" navigation={navigation} showBack />
        <LoadError
          error={loadError}
          message="Couldn't load this event. Check your connection and try again."
          onRetry={() => {
            setIsLoading(true);
            fetchEvent().finally(() => setIsLoading(false));
          }}
          style={{ flex: 1 }}
        />
        </SafeAreaView>
      );
    }
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
      <AppBackground />
      <AppHeader title="Event Details" navigation={navigation} showBack />
      <View style={[styles.centered, { backgroundColor: 'transparent' }]}>
        <Text style={[styles.notFoundTitle, { color: c.text }]}>No longer available</Text>
        <Text style={[styles.notFoundText, { color: c.textMuted }]}>
          This event may have been removed by an admin.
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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'left', 'right']}>
    <AppBackground />
    <AppHeader title="Event Details" navigation={navigation} showBack />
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
        <Text style={[styles.title, { color: c.text }]}>{event.title}</Text>
        <Text style={[styles.detail, { color: c.textMuted }]}>
          {event.eventDate ? new Date(event.eventDate).toLocaleString() : ''}
        </Text>
        <Text style={[styles.detail, { color: c.textMuted }]}>Location: {event.location}</Text>
        {event.postedByAdminName ? (
          <View style={styles.byline}>
            {assetUrl(event.postedByAdminPicture) ? (
              <Image
                source={{ uri: assetUrl(event.postedByAdminPicture) }}
                style={styles.bylineAvatar}
              />
            ) : (
              <View style={[styles.bylineFallback, { backgroundColor: c.surfaceAlt }]}>
                <Text style={[styles.bylineFallbackText, { color: c.primary }]}>
                  {(event.postedByAdminName || '?').charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            <Text style={[styles.detail, { color: c.textMuted }]}>Posted by {event.postedByAdminName}</Text>
          </View>
        ) : null}
        {assetUrl(event.imagePath) && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setViewerImage(assetUrl(event.imagePath))}
            accessibilityLabel="View flyer fullscreen"
          >
            <Image
              source={{ uri: assetUrl(event.imagePath) }}
              style={[styles.flyer, { backgroundColor: c.surfaceAlt, aspectRatio: imgRatio }]}
              resizeMode="contain"
            />
          </TouchableOpacity>
        )}
      </View>

      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>About this event</Text>
        <Text style={[styles.description, { color: c.text }]}>{event.description}</Text>
      </View>

      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text style={[styles.count, { color: c.textMuted }]}>{event.attendeeCount || 0} going</Text>

        <TouchableOpacity
          style={[
            styles.rsvpButton,
            { borderColor: c.border },
            event.isRsvped && { backgroundColor: c.tintSuccess, borderColor: c.success },
          ]}
          onPress={toggleRsvp}
          disabled={isToggling}
        >
          {isToggling ? (
            <ActivityIndicator size="small" color={c.primary} />
          ) : (
            <Text style={[styles.rsvpText, { color: event.isRsvped ? c.success : c.text }]}>
              {event.isRsvped ? 'Cancel RSVP' : "I'm Going"}
            </Text>
          )}
        </TouchableOpacity>
        {rsvpError && (
          <Text style={[styles.rsvpError, { color: c.danger }]}>{rsvpError}</Text>
        )}
      </View>
    </ScrollView>
    <ImageViewer imageUrl={viewerImage} onClose={() => setViewerImage(null)} />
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
  title: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  detail: { fontSize: 13, marginTop: 2 },
  byline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  bylineAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  bylineFallback: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bylineFallbackText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionTitle: { fontSize: 14, fontWeight: '600', marginBottom: 6 },
  description: { fontSize: 14, lineHeight: 21 },
  flyer: {
    width: '100%',
    marginTop: 10,
    borderRadius: 8,
  },
  count: { fontSize: 13, marginBottom: 12 },
  rsvpButton: {
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
  },
  rsvpText: { fontSize: 14 },
  rsvpError: { fontSize: 12, textAlign: 'center', marginTop: 8 },
});

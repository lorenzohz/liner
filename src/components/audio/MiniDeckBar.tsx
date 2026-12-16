import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useSegments } from 'expo-router';
import { IconClose, IconPause, IconPlay } from '@/components/icons/LinerIcons';
import { ProceduralCover } from '@/components/media/ProceduralCover';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import {
  useAudioPlaybackProgress,
  useAudioPreview,
} from '@/services/audio/AudioPreviewProvider';
import { useLinerTheme } from '@/theme/ThemeProvider';

const HIDDEN_ROOT_SEGMENTS = new Set(['auth', 'auth-callback', 'onboarding', 'spotify-callback']);

/**
 * Compact hardware Mini-Deck bar docked cleanly above the bottom tab bar (or safe-area bottom on stack screens)
 * whenever a 30-second disc audio snippet is playing (or showing a brief status toast).
 */
export function MiniDeckBar() {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const { isDesktop } = useResponsiveLayout();

  const { activeTrack, isPlaying, notice, togglePlayPause, stopPreview } = useAudioPreview();
  const { progress } = useAudioPlaybackProgress();

  const rootSegment = segments[0] as string | undefined;
  if (rootSegment && HIDDEN_ROOT_SEGMENTS.has(rootSegment)) {
    return null;
  }

  const isTabsRoute = rootSegment === '(tabs)';
  const bottomOffset =
    isTabsRoute && !isDesktop
      ? Math.max(insets.bottom, 10) + 64
      : Math.max(insets.bottom, 16);

  if (!activeTrack && !notice) return null;

  if (!activeTrack && notice) {
    return (
      <View
        pointerEvents="none"
        style={[
          styles.noticeWrap,
          {
            bottom: bottomOffset,
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.borderStrong,
          },
        ]}
      >
        <Text
          numberOfLines={1}
          style={{
            fontFamily: theme.fonts.mono,
            fontSize: 11,
            fontWeight: '700',
            color: theme.colors.text,
          }}
        >
          {notice}
        </Text>
      </View>
    );
  }

  if (!activeTrack) return null;

  const progressPct = Math.min(100, Math.max(0, progress * 100));

  return (
    <View
      style={[
        styles.bar,
        isDesktop && styles.desktopBar,
        {
          bottom: bottomOffset,
          backgroundColor: theme.isDark ? '#18181E' : '#FFFFFF',
          borderColor: theme.colors.borderStrong,
        },
      ]}
    >
      {/* Precision Top Progress Hairline strictly inset inside rounded pill */}
      <View style={styles.progressWrap}>
        <View
          style={[
            styles.progressTrack,
            { backgroundColor: theme.colors.surfaceAlt },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${progressPct.toFixed(1)}%`,
                backgroundColor: theme.colors.accent,
              },
            ]}
          />
        </View>
      </View>

      <View style={styles.contentRow}>
        <Pressable
          onPress={() =>
            router.push({ pathname: '/item/[id]', params: { id: activeTrack.itemId } })
          }
          style={styles.trackInfo}
        >
          <ProceduralCover
            seed={activeTrack.coverSeed}
            coverUrl={activeTrack.coverUrl}
            size={38}
            borderRadius={6}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[styles.title, { color: theme.colors.text }]}>
              {activeTrack.title}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 10.5,
                color: theme.colors.muted,
                marginTop: 1,
              }}
            >
              {t('audio.previewSubtitle', { artist: activeTrack.artist })}
            </Text>
          </View>
        </Pressable>

        <View style={styles.controls}>
          <Pressable
            onPress={togglePlayPause}
            style={[styles.playBtn, { backgroundColor: theme.colors.accent }]}
            accessibilityLabel={isPlaying ? t('audio.pauseA11y') : t('audio.playA11y')}
          >
            {isPlaying ? (
              <IconPause size={14} color="#FFFFFF" />
            ) : (
              <IconPlay size={14} color="#FFFFFF" />
            )}
          </Pressable>

          <Pressable
            onPress={stopPreview}
            hitSlop={8}
            style={[styles.closeBtn, { backgroundColor: theme.colors.surfaceAlt }]}
            accessibilityLabel={t('audio.closeA11y')}
          >
            <IconClose size={14} color={theme.colors.muted} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  noticeWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 6,
  },
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
  desktopBar: {
    left: undefined,
    right: undefined,
    alignSelf: 'center',
    width: 540,
    maxWidth: '92%',
    borderRadius: 20,
  },
  progressWrap: {
    paddingHorizontal: 12,
    paddingTop: 6,
  },
  progressTrack: {
    height: 3,
    width: '100%',
    borderRadius: 99,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 99,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 10,
  },
  trackInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 13,
    fontWeight: '800',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  playBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

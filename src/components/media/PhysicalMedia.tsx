import React, { useEffect, useId, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { IconPause, IconPlay } from '@/components/icons/LinerIcons';
import { ProceduralCover } from '@/components/media/ProceduralCover';
import { useTranslation } from '@/i18n/useTranslation';
import {
  useAudioPlaybackProgress,
  useAudioPreview,
} from '@/services/audio/AudioPreviewProvider';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { CatalogItem, CoverSeed, MediaFormat } from '@/types/liner';

interface DiscProgressRingProps {
  discSize: number;
  color: string;
  strokeWidth: number;
}

/**
 * Isolated progress subscriber so only the actively playing disc re-renders on audio ticks.
 */
function DiscProgressRing({ discSize, color, strokeWidth }: DiscProgressRingProps) {
  const { progress } = useAudioPlaybackProgress();
  const ringRadius = 29.5;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const progressOffset = ringCircumference * (1 - progress);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={discSize} height={discSize} viewBox="0 0 64 64">
        <Circle
          cx={32}
          cy={32}
          r={ringRadius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={`${ringCircumference}`}
          strokeDashoffset={progressOffset}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

interface PhysicalMediaProps {
  format: MediaFormat;
  coverSeed: CoverSeed;
  coverUrl?: string;
  size?: number;
  active?: boolean;
  interactive?: boolean;
  accentOverride?: string;
  /** When supplied, tapping the disc plays/pauses a 30-second audio snippet while spinning! */
  previewItem?: CatalogItem;
  onPress?: () => void;
}

/**
 * Tactile physical media object — LINER's two iconic formats:
 * - Vinyl LP Sleeve (cardstock sleeve + grooved vinyl with vermilion label)
 * - CD Jewel Case (acrylic hinge spine, diagonal polycarbonate glare + iridescent optical CD)
 *
 * When `previewItem` is passed, tapping the disc slides it out, spins smoothly while playing
 * a 30-second audio snippet, shows a Signal Vermilion progress arc, and cleanly cancels
 * animations on pause/unmount (zero UI-thread spin leaks).
 */
export function PhysicalMedia({
  format,
  coverSeed,
  coverUrl,
  size = 76,
  active = false,
  interactive = true,
  accentOverride,
  previewItem,
  onPress,
}: PhysicalMediaProps) {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const uid = useId().replace(/:/g, '');
  const cdGradId = `pm-cd-${uid}`;
  const glareId = `pm-glare-${uid}`;

  const audio = useAudioPreview();
  const isAudioTarget = Boolean(previewItem && audio.activeTrack?.key === previewItem.id);
  const isPlayingThis = Boolean(isAudioTarget && audio.isPlaying);
  const isLoadingThis = Boolean(previewItem && audio.loadingKey === previewItem.id);

  const [manualPeek, setManualPeek] = useState<boolean | null>(null);
  const [prevActive, setPrevActive] = useState(active);
  if (prevActive !== active) {
    setPrevActive(active);
    setManualPeek(null);
  }

  const peeked = previewItem ? isPlayingThis || isLoadingThis || active : (manualPeek ?? active);
  const spinning = previewItem ? isPlayingThis : peeked;

  const restPeek = Math.round(size * 0.22);
  const activePeek = Math.round(size * 0.30);
  const slideX = useSharedValue(peeked ? activePeek : restPeek);
  const rotation = useSharedValue(0);

  useEffect(() => {
    slideX.value = withSpring(peeked ? activePeek : restPeek, {
      damping: 15,
      stiffness: 190,
      mass: 0.7,
    });
  }, [peeked, activePeek, restPeek, slideX]);

  useEffect(() => {
    if (spinning) {
      rotation.value = withRepeat(
        withTiming(rotation.value + 360, {
          duration: 7500,
          easing: Easing.linear,
        }),
        -1,
        false
      );
    } else {
      cancelAnimation(rotation);
    }

    return () => {
      cancelAnimation(rotation);
    };
  }, [spinning, rotation]);

  const discAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slideX.value }, { rotate: `${rotation.value}deg` }],
  }));

  const discSize = Math.round(size * 0.88);
  const discLeft = Math.round(size * 0.12);
  const totalWidth = Math.max(size, discLeft + activePeek + discSize + 2);
  const spineW = Math.max(7, Math.round(size * 0.11));
  const artW = Math.max(16, size - spineW);
  const labelColor = accentOverride || theme.colors.accent;

  const handlePress = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    if (previewItem) {
      void audio.toggleItemPreview(previewItem);
      onPress?.();
      return;
    }
    if (interactive) {
      setManualPeek(!peeked);
    }
    onPress?.();
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={!interactive && !previewItem && !onPress}
      style={[styles.container, { width: totalWidth, height: size }]}
      accessibilityRole="button"
      accessibilityLabel={
        previewItem
          ? isPlayingThis
            ? t('audio.pauseItemA11y', { title: previewItem.title })
            : t('audio.previewItemA11y', { title: previewItem.title })
          : format === 'vinyl'
            ? t('audio.vinylSleeveA11y')
            : t('audio.cdJewelA11y')
      }
    >
      {/* Peeking Disc Layer */}
      <Animated.View
        style={[
          styles.discLayer,
          {
            width: discSize,
            height: discSize,
            borderRadius: discSize / 2,
            top: Math.round((size - discSize) / 2),
            left: discLeft,
          },
          discAnimStyle,
        ]}
      >
        {format === 'vinyl' ? (
          <Svg width={discSize} height={discSize} viewBox="0 0 64 64">
            <Circle cx={32} cy={32} r={30.5} fill="#0E0F13" stroke="#27272A" strokeWidth={1.2} />
            <Circle cx={32} cy={32} r={25.5} fill="none" stroke="#232329" strokeWidth={0.9} />
            <Circle cx={32} cy={32} r={20.5} fill="none" stroke="#27272F" strokeWidth={0.9} />
            <Circle cx={32} cy={32} r={15.5} fill="none" stroke="#31313A" strokeWidth={0.8} />
            <Path
              d="M12 19 A24 24 0 0 1 28 9"
              fill="none"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={2}
              strokeLinecap="round"
            />
            <Circle cx={32} cy={32} r={10.5} fill={labelColor} />
            <Circle cx={32} cy={32} r={2.6} fill="#09090B" />
          </Svg>
        ) : (
          <Svg width={discSize} height={discSize} viewBox="0 0 64 64">
            <Defs>
              <LinearGradient id={cdGradId} x1="4" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
                <Stop offset="0%" stopColor="#E2E8F0" />
                <Stop offset="24%" stopColor="#A5F3FC" />
                <Stop offset="46%" stopColor="#F5D0FE" />
                <Stop offset="68%" stopColor="#FEF08A" />
                <Stop offset="86%" stopColor="#BAE6FD" />
                <Stop offset="100%" stopColor="#CBD5E1" />
              </LinearGradient>
            </Defs>
            <Circle cx={32} cy={32} r={30.5} fill={`url(#${cdGradId})`} stroke="#FFFFFF" strokeWidth={1.3} />
            <Circle cx={32} cy={32} r={22} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth={0.9} />
            <Path
              d="M12 20 A24 24 0 0 1 30 9"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={2.4}
              strokeLinecap="round"
              opacity={0.85}
            />
            <Circle cx={32} cy={32} r={10} fill="rgba(255,255,255,0.78)" stroke="#94A3B8" strokeWidth={1.2} />
            <Circle cx={32} cy={32} r={4.4} fill={theme.colors.bg} stroke="#94A3B8" strokeWidth={0.9} />
          </Svg>
        )}

        {isPlayingThis && (
          <DiscProgressRing
            discSize={discSize}
            color={labelColor}
            strokeWidth={format === 'vinyl' ? 2.4 : 2.6}
          />
        )}
      </Animated.View>

      {/* Sleeve / Jewel Case Front Layer */}
      {format === 'cd' ? (
        <View
          style={[
            styles.jewelCase,
            {
              width: size,
              height: size,
              borderColor: theme.isDark ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.85)',
              backgroundColor: '#18181B',
            },
          ]}
        >
          <View
            style={[
              styles.jewelSpine,
              {
                width: spineW,
                backgroundColor: theme.isDark ? '#CBD5E1' : '#E2E8F0',
              },
            ]}
          >
            <View style={styles.hingeDot} />
            <View style={styles.hingeDot} />
          </View>

          <View style={[styles.jewelArtArea, { width: artW, height: size }]}>
            <ProceduralCover seed={coverSeed} coverUrl={coverUrl} size={artW} borderRadius={0} />
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={artW} height={size} viewBox="0 0 100 100">
                <Defs>
                  <LinearGradient id={glareId} x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.44" />
                    <Stop offset="36%" stopColor="#FFFFFF" stopOpacity="0.06" />
                    <Stop offset="40%" stopColor="#FFFFFF" stopOpacity="0" />
                    <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.16" />
                  </LinearGradient>
                </Defs>
                <Rect width={100} height={100} fill={`url(#${glareId})`} />
              </Svg>
            </View>
          </View>
        </View>
      ) : (
        <View
          style={[
            styles.vinylSleeve,
            {
              width: size,
              height: size,
              borderColor: theme.isDark ? 'rgba(255,255,255,0.18)' : 'rgba(21,20,18,0.18)',
            },
          ]}
        >
          <ProceduralCover seed={coverSeed} coverUrl={coverUrl} size={size} borderRadius={4} />
          <View style={styles.sleeveEdgeCrease} pointerEvents="none" />
        </View>
      )}

      {/* Subtle Audio Playback Micro-Badge when Previewable */}
      {previewItem && (
        <View
          pointerEvents="none"
          style={[
            styles.playBadge,
            {
              backgroundColor: isPlayingThis ? labelColor : 'rgba(12,12,14,0.72)',
              left: size - 22,
              bottom: 4,
            },
          ]}
        >
          {isLoadingThis ? (
            <ActivityIndicator size={10} color="#FFFFFF" />
          ) : isPlayingThis ? (
            <IconPause size={9} color="#FFFFFF" />
          ) : (
            <IconPlay size={9} color="#FFFFFF" />
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    justifyContent: 'center',
  },
  discLayer: {
    position: 'absolute',
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  vinylSleeve: {
    borderRadius: 5,
    overflow: 'hidden',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 5,
  },
  sleeveEdgeCrease: {
    position: 'absolute',
    left: 3,
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  jewelCase: {
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1.2,
    flexDirection: 'row',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 5,
  },
  jewelSpine: {
    height: '100%',
    borderRightWidth: 1,
    borderRightColor: 'rgba(100,116,139,0.45)',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  hingeDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#64748B',
  },
  jewelArtArea: {
    flex: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0E0F13',
  },
  playBadge: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.65)',
  },
});

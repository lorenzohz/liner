import React, { useId, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import {
  AvatarBorderOverlay,
  getAvatarInnerDiameter,
  normalizeAvatarBorderId,
} from '@/components/media/AvatarBorders';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { AvatarBorderId } from '@/types/liner';

interface HoloAvatarDiscProps {
  initial: string;
  size?: number;
  ringColor?: string;
  avatarUrl?: string | null;
  borderId?: AvatarBorderId | null;
}

/**
 * Pure SVG holographic CD avatar disc with optional synced photo and pure-SVG Discord-style border.
 * Zero AI images: falls back to pure-SVG CD disc + initial when no photo is set or image load fails.
 */
export function HoloAvatarDisc({
  initial,
  size = 48,
  ringColor,
  avatarUrl,
  borderId,
}: HoloAvatarDiscProps) {
  const theme = useLinerTheme();
  const uid = useId().replace(/:/g, '');
  const gradId = `av-cd-${uid}`;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const imageError = Boolean(avatarUrl && failedUrl === avatarUrl);
  const resolvedBorder = normalizeAvatarBorderId(borderId);
  const innerSize = getAvatarInnerDiameter(size, resolvedBorder);
  const centerSize = Math.round(innerSize * 0.44);
  const showPhoto = Boolean(avatarUrl && avatarUrl.trim().length > 0 && !imageError);

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      {showPhoto ? (
        <View
          style={[
            styles.photoClip,
            {
              width: innerSize,
              height: innerSize,
              borderRadius: innerSize / 2,
              backgroundColor: theme.colors.surfaceAlt,
            },
          ]}
        >
          <Image
            source={{ uri: avatarUrl as string }}
            style={{ width: innerSize, height: innerSize }}
            resizeMode="cover"
            onError={() => setFailedUrl(avatarUrl ?? null)}
          />
        </View>
      ) : (
        <View
          style={[
            styles.discWrap,
            {
              width: innerSize,
              height: innerSize,
              borderRadius: innerSize / 2,
            },
          ]}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={innerSize} height={innerSize} viewBox="0 0 64 64">
              <Defs>
                <LinearGradient
                  id={gradId}
                  x1="4"
                  y1="6"
                  x2="60"
                  y2="58"
                  gradientUnits="userSpaceOnUse"
                >
                  <Stop offset="0%" stopColor="#E2E8F0" />
                  <Stop offset="28%" stopColor="#BAE6FD" />
                  <Stop offset="55%" stopColor="#F5D0FE" />
                  <Stop offset="80%" stopColor="#FEF08A" />
                  <Stop offset="100%" stopColor="#CBD5E1" />
                </LinearGradient>
              </Defs>
              <Circle
                cx={32}
                cy={32}
                r={30}
                fill={`url(#${gradId})`}
                stroke={
                  resolvedBorder === 'none'
                    ? ringColor || theme.colors.borderStrong
                    : 'rgba(255,255,255,0.4)'
                }
                strokeWidth={resolvedBorder === 'none' ? 2.2 : 1}
              />
              <Circle
                cx={32}
                cy={32}
                r={21}
                fill="none"
                stroke="rgba(255,255,255,0.55)"
                strokeWidth={1}
              />
            </Svg>
          </View>

          <View
            style={[
              styles.hub,
              {
                width: centerSize,
                height: centerSize,
                borderRadius: centerSize / 2,
                backgroundColor: '#151412',
                borderColor: 'rgba(255,255,255,0.75)',
              },
            ]}
          >
            <Text
              style={{
                color: '#F6F4EF',
                fontFamily: theme.fonts.mono,
                fontWeight: '800',
                fontSize: Math.max(9, Math.round(innerSize * 0.24)),
              }}
            >
              {(initial || 'L').slice(0, 1).toUpperCase()}
            </Text>
          </View>
        </View>
      )}

      {(resolvedBorder !== 'none' || showPhoto || ringColor) && (
        <AvatarBorderOverlay borderId={resolvedBorder} size={size} ringColor={ringColor} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  photoClip: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  discWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  hub: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
});

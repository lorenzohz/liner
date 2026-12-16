import React, { useId } from 'react';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useLinerTheme } from '@/theme/ThemeProvider';

interface StylizedHeartProps {
  liked: boolean;
  count: number;
  size?: number;
  onPress: () => void;
}

/**
 * LINER's stylized Y2K Beveled-Groove Heart — pure geometric SVG.
 * Unliked: crisp faceted chrome outline.
 * Liked: luminous Signal Vermilion gradient with specular bevel highlight + concentric inner groove + spring pop.
 */
export function StylizedHeart({ liked, count, size = 19, onPress }: StylizedHeartProps) {
  const theme = useLinerTheme();
  const uid = useId().replace(/:/g, '');
  const gradId = `liner-heart-grad-${uid}`;
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePress = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(
        liked ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium
      ).catch(() => {});
    }
    scale.set(
      withSequence(
        withTiming(liked ? 0.9 : 1.18, {
          duration: 75,
          easing: Easing.out(Easing.quad),
        }),
        withTiming(1, {
          duration: 110,
          easing: Easing.out(Easing.quad),
        })
      )
    );
    onPress();
  };

  // Faceted geometric Y2K jewel-cut heart path
  const outerPath =
    'M12 21.2L3.5 12.9C1.8 11.2 1.8 8.3 3.5 6.4L5.8 4.2C7.4 2.8 9.9 3.1 11.2 4.8L12 5.9L12.8 4.8C14.1 3.1 16.6 2.8 18.2 4.2L20.5 6.4C22.2 8.3 22.2 11.2 20.5 12.9L12 21.2Z';

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={8}
      style={[
        styles.pill,
        {
          backgroundColor: liked ? theme.colors.accentSoft : 'transparent',
          borderColor: liked ? theme.colors.accent : theme.colors.border,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={liked ? `Unlike, ${count} likes` : `Like, ${count} likes`}
    >
      <Animated.View style={animStyle}>
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Defs>
            <LinearGradient id={gradId} x1="2" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
              <Stop offset="0%" stopColor={theme.colors.accent} />
              <Stop offset="58%" stopColor="#FF5436" />
              <Stop offset="100%" stopColor={theme.colors.foil} />
            </LinearGradient>
          </Defs>

          <Path
            d={outerPath}
            fill={liked ? `url(#${gradId})` : 'none'}
            stroke={liked ? theme.colors.accent : theme.colors.muted}
            strokeWidth={liked ? 1.5 : 1.85}
            strokeLinejoin="round"
          />

          {/* Y2K Acrylic Specular Highlight & Inner Vinyl Groove */}
          {liked ? (
            <>
              <Path
                d="M6.4 7.4L7.9 6.1C8.5 5.6 9.4 5.7 9.9 6.3"
                stroke="#FFFFFF"
                strokeWidth={1.6}
                strokeLinecap="round"
                opacity={0.82}
              />
              <Path
                d="M12 16.8L7.2 12.1"
                stroke="#FFFFFF"
                strokeWidth={1.1}
                strokeLinecap="round"
                opacity={0.35}
              />
            </>
          ) : (
            <Path
              d="M7.2 8.2L8.4 7.1"
              stroke={theme.colors.muted}
              strokeWidth={1.3}
              strokeLinecap="round"
              opacity={0.55}
            />
          )}
        </Svg>
      </Animated.View>

      {count > 0 && (
        <Text
          style={{
            fontFamily: theme.fonts.mono,
            fontSize: 11.5,
            fontWeight: '800',
            color: liked ? theme.colors.accent : theme.colors.muted,
          }}
        >
          {count}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
});

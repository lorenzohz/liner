import React, { useId } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, { ClipPath, Defs, Path, Rect } from 'react-native-svg';
import { useTranslation } from '@/i18n/useTranslation';
import { useLinerTheme } from '@/theme/ThemeProvider';

const STAR_PATH =
  'M12 2.2l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.1l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.2z';

interface StarGlyphProps {
  fillState: 'full' | 'half' | 'empty';
  size: number;
  activeColor: string;
  emptyColor: string;
  clipId: string;
}

function StarGlyph({ fillState, size, activeColor, emptyColor, clipId }: StarGlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <ClipPath id={clipId}>
          <Rect x={0} y={0} width={12} height={24} />
        </ClipPath>
      </Defs>
      <Path d={STAR_PATH} fill={emptyColor} />
      {fillState === 'full' && <Path d={STAR_PATH} fill={activeColor} />}
      {fillState === 'half' && (
        <Path d={STAR_PATH} fill={activeColor} clipPath={`url(#${clipId})`} />
      )}
    </Svg>
  );
}

interface HalfStarDisplayProps {
  rating: number | null;
  size?: number;
  showNumeric?: boolean;
  accentOverride?: string;
}

export function HalfStarDisplay({
  rating,
  size = 15,
  showNumeric = true,
  accentOverride,
}: HalfStarDisplayProps) {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const baseId = useId().replace(/:/g, '');
  const activeColor = accentOverride || theme.colors.accent;
  const emptyColor = theme.isDark ? 'rgba(255,255,255,0.16)' : 'rgba(21,20,18,0.14)';

  if (rating === null) {
    return (
      <Text
        style={{
          fontFamily: theme.fonts.mono,
          fontSize: 11,
          color: theme.colors.muted,
          fontWeight: '600',
        }}
      >
        {t('common.logged')}
      </Text>
    );
  }

  return (
    <View style={styles.row}>
      {[1, 2, 3, 4, 5].map((starIndex) => {
        const fillState =
          rating >= starIndex ? 'full' : rating >= starIndex - 0.5 ? 'half' : 'empty';
        return (
          <StarGlyph
            key={starIndex}
            fillState={fillState}
            size={size}
            activeColor={activeColor}
            emptyColor={emptyColor}
            clipId={`hs-${baseId}-${starIndex}`}
          />
        );
      })}
      {showNumeric && (
        <Text
          style={{
            fontFamily: theme.fonts.mono,
            fontSize: Math.max(11, size - 2),
            fontWeight: '800',
            color: theme.colors.text,
            marginLeft: 5,
          }}
        >
          {rating.toFixed(1)}
        </Text>
      )}
    </View>
  );
}

interface HalfStarPickerProps {
  value: number | null;
  onChange: (next: number | null) => void;
}

/**
 * Interactive 0.5–5.0 half-star picker:
 * Tap a star once for full star, tap again to step down to half-star,
 * plus crisp 0.5 step selector & explicit 'Unrated' pill.
 */
export function HalfStarPicker({ value, onChange }: HalfStarPickerProps) {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const baseId = useId().replace(/:/g, '');
  const emptyColor = theme.isDark ? 'rgba(255,255,255,0.18)' : 'rgba(21,20,18,0.15)';

  const triggerHaptic = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
  };

  const handleStarTap = (starIndex: number) => {
    triggerHaptic();
    if (value === starIndex) {
      onChange(starIndex - 0.5);
    } else if (value === starIndex - 0.5) {
      onChange(starIndex);
    } else {
      onChange(starIndex);
    }
  };

  const steps = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

  return (
    <View style={styles.pickerWrap}>
      <View style={styles.pickerTopRow}>
        <View style={styles.starsTapRow}>
          {[1, 2, 3, 4, 5].map((starIndex) => {
            const fillState =
              value !== null && value >= starIndex
                ? 'full'
                : value !== null && value >= starIndex - 0.5
                  ? 'half'
                  : 'empty';
            return (
              <Pressable
                key={starIndex}
                onPress={() => handleStarTap(starIndex)}
                hitSlop={6}
                style={styles.starBtn}
              >
                <StarGlyph
                  fillState={fillState}
                  size={30}
                  activeColor={theme.colors.accent}
                  emptyColor={emptyColor}
                  clipId={`hp-${baseId}-${starIndex}`}
                />
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => {
            triggerHaptic();
            onChange(value === null ? 4.0 : null);
          }}
          style={[
            styles.unratedBtn,
            {
              backgroundColor: value === null ? theme.colors.accentSoft : theme.colors.surfaceAlt,
              borderColor: value === null ? theme.colors.accent : theme.colors.border,
            },
          ]}
        >
          <Text
            style={{
              fontFamily: theme.fonts.mono,
              fontSize: 11,
              fontWeight: '800',
              color: value === null ? theme.colors.accent : theme.colors.muted,
            }}
          >
            {value === null ? t('common.unrated') : value.toFixed(1)}
          </Text>
        </Pressable>
      </View>

      <View style={styles.stepRow}>
        {steps.map((s) => {
          const active = value === s;
          return (
            <Pressable
              key={s}
              onPress={() => {
                triggerHaptic();
                onChange(s);
              }}
              style={[
                styles.stepChip,
                {
                  backgroundColor: active ? theme.colors.accent : theme.colors.surfaceAlt,
                },
              ]}
            >
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10.5,
                  fontWeight: '700',
                  color: active ? theme.colors.accentText : theme.colors.muted,
                }}
              >
                {s}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  pickerWrap: {
    gap: 10,
  },
  pickerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  starsTapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  starBtn: {
    padding: 2,
  },
  unratedBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 1,
  },
  stepRow: {
    flexDirection: 'row',
    gap: 4,
  },
  stepChip: {
    flex: 1,
    paddingVertical: 5,
    borderRadius: 6,
    alignItems: 'center',
  },
});

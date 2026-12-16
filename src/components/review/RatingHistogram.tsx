import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '@/i18n/useTranslation';
import { useLinerTheme } from '@/theme/ThemeProvider';

interface RatingHistogramProps {
  buckets: number[]; // 10 buckets (0.5 through 5.0)
  height?: number;
  label?: string;
}

/**
 * Compact 10-bar Letterboxd-style rating distribution histogram (0.5★ → 5.0★).
 */
export function RatingHistogram({
  buckets,
  height = 44,
  label,
}: RatingHistogramProps) {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const maxVal = Math.max(1, ...buckets);
  const resolvedLabel = label ?? t('histogram.defaultLabel');

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            { fontFamily: theme.fonts.mono, color: theme.colors.muted, flexShrink: 1 },
          ]}
        >
          {resolvedLabel}
        </Text>
        <Text style={[styles.label, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
          0.5★ → 5.0★
        </Text>
      </View>

      <View style={[styles.barsRow, { height }]}>
        {buckets.map((count, idx) => {
          const pct = count === 0 ? 10 : Math.max(16, Math.round((count / maxVal) * 100));
          const fillColor =
            count === 0
              ? theme.colors.border
              : idx >= 7
                ? theme.colors.accent
                : theme.colors.borderStrong;
          return (
            <View key={idx} style={styles.barCol}>
              <View
                style={[
                  styles.bar,
                  {
                    height: `${pct}%`,
                    backgroundColor: fillColor,
                    opacity: count === 0 ? 0.35 : 1,
                  },
                ]}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  barCol: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
  },
  bar: {
    width: '100%',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
});

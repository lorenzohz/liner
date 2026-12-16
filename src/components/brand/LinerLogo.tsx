import React, { useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useLinerTheme } from '@/theme/ThemeProvider';

interface LinerLogoProps {
  size?: number;
  accentOverride?: string;
  holeColor?: string;
  monochrome?: boolean;
}

/**
 * LINER Logo — Variant A ("Full Disc Peek")
 * Pure vector SVG: an optical iridescent CD sliding halfway out from the left edge
 * of a Signal Vermilion liner-note booklet with ruled review lines & amber accent bar.
 */
export function LinerLogo({
  size = 32,
  accentOverride,
  holeColor,
  monochrome = false,
}: LinerLogoProps) {
  const theme = useLinerTheme();
  const uid = useId().replace(/:/g, '');
  const gradId = `liner-cd-grad-${uid}`;

  const bookletFill = monochrome ? theme.colors.text : accentOverride || theme.colors.accent;
  const spindleBg = holeColor || theme.colors.bg;
  const lineFill = monochrome ? theme.colors.bg : '#FFFFFF';
  const amberFill = monochrome ? theme.colors.bg : theme.colors.foil;

  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Defs>
        <LinearGradient id={gradId} x1="6" y1="10" x2="36" y2="54" gradientUnits="userSpaceOnUse">
          <Stop offset="0%" stopColor="#E2E8F0" />
          <Stop offset="28%" stopColor="#A5F3FC" />
          <Stop offset="52%" stopColor="#FFFFFF" />
          <Stop offset="76%" stopColor="#FDE68A" />
          <Stop offset="100%" stopColor="#CBD5E1" />
        </LinearGradient>
      </Defs>

      {/* Peeking Optical CD sliding from behind the left edge */}
      <Circle
        cx={25}
        cy={32}
        r={21}
        fill={monochrome ? 'none' : `url(#${gradId})`}
        stroke={monochrome ? theme.colors.text : '#94A3B8'}
        strokeWidth={monochrome ? 2.4 : 1.4}
      />
      <Circle
        cx={25}
        cy={32}
        r={15.5}
        stroke={monochrome ? theme.colors.text : '#64748B'}
        strokeOpacity={0.3}
        strokeWidth={1}
      />
      {!monochrome && (
        <Path
          d="M11 21 A17 17 0 0 1 23 14"
          stroke="#FFFFFF"
          strokeWidth={2.4}
          strokeLinecap="round"
          opacity={0.92}
        />
      )}
      <Circle
        cx={25}
        cy={32}
        r={8}
        fill={monochrome ? 'none' : 'rgba(255,255,255,0.75)'}
        stroke={monochrome ? theme.colors.text : '#94A3B8'}
        strokeWidth={1.3}
      />
      <Circle
        cx={25}
        cy={32}
        r={3.6}
        fill={monochrome ? theme.colors.text : spindleBg}
        stroke={monochrome ? 'none' : '#94A3B8'}
        strokeWidth={0.9}
      />

      {/* Signal Vermilion Liner Booklet */}
      <Rect x={25} y={9} width={34} height={46} rx={6} fill={bookletFill} />
      <Line
        x1={29.5}
        y1={12}
        x2={29.5}
        y2={52}
        stroke={lineFill}
        strokeOpacity={0.32}
        strokeWidth={1.5}
      />

      {/* Ruled Liner Notes */}
      <Rect x={34} y={18} width={18} height={3.6} rx={1.8} fill={lineFill} />
      <Rect x={34} y={26} width={13} height={3.6} rx={1.8} fill={lineFill} opacity={0.86} />
      <Rect x={34} y={34} width={9} height={3.6} rx={1.8} fill={lineFill} opacity={0.65} />
      <Rect x={34} y={42} width={18} height={3.6} rx={1.8} fill={amberFill} />
    </Svg>
  );
}

interface LinerWordmarkProps {
  iconSize?: number;
  fontSize?: number;
  subtitle?: string;
  accentOverride?: string;
}

export function LinerWordmark({
  iconSize = 28,
  fontSize = 16,
  subtitle,
  accentOverride,
}: LinerWordmarkProps) {
  const theme = useLinerTheme();

  return (
    <View style={styles.row}>
      <LinerLogo size={iconSize} accentOverride={accentOverride} />
      <View>
        <Text
          style={{
            fontFamily: theme.fonts.mono,
            fontSize,
            fontWeight: '900',
            letterSpacing: 3,
            color: theme.colors.text,
            lineHeight: fontSize + 2,
          }}
        >
          LINER
        </Text>
        {subtitle ? (
          <Text
            style={{
              fontFamily: theme.fonts.mono,
              fontSize: 10,
              letterSpacing: 0.8,
              color: theme.colors.muted,
              marginTop: 1,
            }}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});

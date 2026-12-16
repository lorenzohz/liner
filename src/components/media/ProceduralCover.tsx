import React, { useId, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import type { CoverSeed } from '@/types/liner';

interface ProceduralCoverProps {
  seed: CoverSeed;
  coverUrl?: string;
  size: number;
  borderRadius?: number;
}

/**
 * Displays official album artwork when `coverUrl` is supplied from Spotify/music APIs,
 * and falls back to 100% procedural geometric SVG artwork (zero AI-generated images)
 * when `coverUrl` is absent or fails to load.
 */
export function ProceduralCover({
  seed,
  coverUrl,
  size,
  borderRadius = 4,
}: ProceduralCoverProps) {
  const uid = useId().replace(/:/g, '');
  const g1 = `pc-g1-${uid}`;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const imageError = Boolean(coverUrl && failedUrl === coverUrl);

  if (coverUrl && !imageError) {
    return (
      <Image
        source={{ uri: coverUrl }}
        style={{ width: size, height: size, borderRadius }}
        resizeMode="cover"
        onError={() => setFailedUrl(coverUrl)}
      />
    );
  }

  return (
    <View style={[styles.wrap, { width: size, height: size, borderRadius }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {seed === 'amber' && (
          <>
            <Defs>
              <LinearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#FF5436" />
                <Stop offset="55%" stopColor="#F59E0B" />
                <Stop offset="100%" stopColor="#1E1B4B" />
              </LinearGradient>
            </Defs>
            <Rect width={100} height={100} fill={`url(#${g1})`} />
            <Circle cx={50} cy={43} r={22} fill="#FEF08A" />
            <Rect x={0} y={56} width={100} height={4} fill="#18181B" opacity={0.65} />
            <Rect x={0} y={64} width={100} height={36} fill="#111318" opacity={0.9} />
            <Line
              x1={14}
              y1={80}
              x2={86}
              y2={80}
              stroke="#FBBF24"
              strokeWidth={2.5}
              strokeDasharray="6 4"
            />
          </>
        )}

        {seed === 'horizon' && (
          <>
            <Defs>
              <LinearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#18181B" />
                <Stop offset="100%" stopColor="#E83A1E" />
              </LinearGradient>
            </Defs>
            <Rect width={100} height={100} fill={`url(#${g1})`} />
            <Circle cx={50} cy={50} r={32} fill="none" stroke="#FBBF24" strokeWidth={2.2} />
            <Circle
              cx={50}
              cy={50}
              r={20}
              fill="none"
              stroke="#FAF5E8"
              strokeWidth={1.5}
              strokeDasharray="5 3"
            />
            <Circle cx={50} cy={50} r={9} fill="#FAF5E8" />
          </>
        )}

        {seed === 'chrome' && (
          <>
            <Defs>
              <LinearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#0F172A" />
                <Stop offset="100%" stopColor="#1E3A8A" />
              </LinearGradient>
            </Defs>
            <Rect width={100} height={100} fill={`url(#${g1})`} />
            <Polygon points="50,14 84,74 16,74" fill="none" stroke="#38BDF8" strokeWidth={2.5} />
            <Circle cx={50} cy={54} r={11} fill="#F8FAFC" />
            <Circle cx={50} cy={54} r={4} fill="#0F172A" />
          </>
        )}

        {seed === 'mint' && (
          <>
            <Rect width={100} height={100} fill="#ECFDF5" />
            <Circle cx={36} cy={40} r={24} fill="#10B981" opacity={0.88} />
            <Circle cx={65} cy={58} r={24} fill="#0F172A" opacity={0.86} />
            <Rect x={14} y={77} width={72} height={9} rx={2} fill="#064E3B" />
          </>
        )}

        {seed === 'velvet' && (
          <>
            <Defs>
              <RadialGradient id={g1} cx="35%" cy="30%" r="75%">
                <Stop offset="0%" stopColor="#F472B6" />
                <Stop offset="55%" stopColor="#7E22CE" />
                <Stop offset="100%" stopColor="#1E1B4B" />
              </RadialGradient>
            </Defs>
            <Rect width={100} height={100} fill={`url(#${g1})`} />
            <Rect
              x={22}
              y={22}
              width={56}
              height={56}
              rx={28}
              fill="none"
              stroke="#FDF2F8"
              strokeWidth={1.6}
            />
            <Polygon points="50,22 78,50 50,78 22,50" fill="none" stroke="#FDE047" strokeWidth={2} />
            <Circle cx={50} cy={50} r={8} fill="#FDF2F8" />
          </>
        )}

        {seed === 'vermilion' && (
          <>
            <Rect width={100} height={100} fill="#FAF5E8" />
            <Rect x={0} y={0} width={50} height={50} fill="#E83A1E" />
            <Rect x={50} y={50} width={50} height={50} fill="#151412" />
            <Circle cx={50} cy={50} r={22} fill="#FBBF24" stroke="#151412" strokeWidth={3} />
            <Circle cx={50} cy={50} r={6} fill="#151412" />
          </>
        )}

        {seed === 'cobalt' && (
          <>
            <Rect width={100} height={100} fill="#0B1224" />
            <Path d="M8 68 Q30 18 52 50 T92 28" fill="none" stroke="#38BDF8" strokeWidth={4} />
            <Path d="M8 82 Q30 32 52 64 T92 42" fill="none" stroke="#FF5436" strokeWidth={2.5} />
            <Circle cx={74} cy={22} r={8} fill="#FBBF24" />
          </>
        )}

        {seed === 'noir' && (
          <>
            <Rect width={100} height={100} fill="#111114" />
            <Circle cx={50} cy={50} r={34} fill="none" stroke="#E2E8F0" strokeWidth={1.6} />
            <Circle cx={50} cy={50} r={24} fill="none" stroke="#E83A1E" strokeWidth={2.5} />
            <Line x1={16} y1={50} x2={84} y2={50} stroke="#F6F4EF" strokeWidth={1.5} />
            <Circle cx={50} cy={50} r={6} fill="#F6F4EF" />
          </>
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
  },
});

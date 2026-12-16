import React, { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  Rect,
  Stop,
} from 'react-native-svg';
import type { TranslationKey } from '@/i18n/types';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { AvatarBorderId } from '@/types/liner';

export type { AvatarBorderId } from '@/types/liner';

export interface AvatarBorderMeta {
  id: AvatarBorderId;
  labelKey: TranslationKey;
  previewColors: readonly [string, string, string];
}

export const AVATAR_BORDERS: readonly AvatarBorderMeta[] = [
  {
    id: 'none',
    labelKey: 'border.none',
    previewColors: ['#CBD5E1', '#64748B', '#1E293B'],
  },
  {
    id: 'chrome-holo',
    labelKey: 'border.chromeHolo',
    previewColors: ['#A5F3FC', '#F5D0FE', '#FEF08A'],
  },
  {
    id: 'vinyl-groove',
    labelKey: 'border.vinylGroove',
    previewColors: ['#0E0F13', '#27272A', '#E83A1E'],
  },
  {
    id: 'jewel-tab',
    labelKey: 'border.jewelTab',
    previewColors: ['#F8FAFC', '#94A3B8', '#38BDF8'],
  },
  {
    id: 'vfd-eq',
    labelKey: 'border.vfdEq',
    previewColors: ['#18181B', '#FBBF24', '#FF5436'],
  },
  {
    id: 'cassette-spool',
    labelKey: 'border.cassetteSpool',
    previewColors: ['#CBD5E1', '#475569', '#E83A1E'],
  },
  {
    id: 'laser-orb',
    labelKey: 'border.laserOrb',
    previewColors: ['#2D5BFF', '#38BDF8', '#F8FAFC'],
  },
  {
    id: 'promo-seal',
    labelKey: 'border.promoSeal',
    previewColors: ['#F59E0B', '#FEF08A', '#E83A1E'],
  },
  {
    id: 'pride-rainbow',
    labelKey: 'border.prideRainbow',
    previewColors: ['#E40303', '#FFED00', '#750787'],
  },
  {
    id: 'pride-trans',
    labelKey: 'border.prideTrans',
    previewColors: ['#5BCEFA', '#F5A9B8', '#FFFFFF'],
  },
  {
    id: 'pride-bi',
    labelKey: 'border.prideBi',
    previewColors: ['#D60270', '#9B4F96', '#0038A8'],
  },
  {
    id: 'pride-lesbian',
    labelKey: 'border.prideLesbian',
    previewColors: ['#D52D00', '#FF9A56', '#A30262'],
  },
  {
    id: 'pride-nonbinary',
    labelKey: 'border.prideNonbinary',
    previewColors: ['#FCF434', '#9C59D1', '#2C2C2C'],
  },
  {
    id: 'pride-pan',
    labelKey: 'border.pridePan',
    previewColors: ['#FF218C', '#FFD800', '#21B1FF'],
  },
] as const;

const VALID_BORDER_IDS = new Set<AvatarBorderId>(AVATAR_BORDERS.map((b) => b.id));

export function normalizeAvatarBorderId(raw: string | null | undefined): AvatarBorderId {
  if (raw && VALID_BORDER_IDS.has(raw as AvatarBorderId)) {
    return raw as AvatarBorderId;
  }
  return 'none';
}

export function getAvatarInnerDiameter(size: number, borderId: AvatarBorderId): number {
  if (borderId === 'none') return size;
  return Math.max(16, Math.round(size * 0.76));
}

function buildScallopedRingPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number
): string {
  const cmds: string[] = [];
  const total = points * 2;
  for (let i = 0; i < total; i += 1) {
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    cmds.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  cmds.push('Z');
  return cmds.join(' ');
}

function fourPointStar(cx: number, cy: number, r: number): string {
  const inner = r * 0.34;
  return [
    `M${cx} ${cy - r}`,
    `L${cx + inner} ${cy - inner}`,
    `L${cx + r} ${cy}`,
    `L${cx + inner} ${cy + inner}`,
    `L${cx} ${cy + r}`,
    `L${cx - inner} ${cy + inner}`,
    `L${cx - r} ${cy}`,
    `L${cx - inner} ${cy - inner}`,
    'Z',
  ].join(' ');
}

function buildSegmentedRingArcs(colors: readonly string[], r = 34.5) {
  const count = colors.length;
  const step = (Math.PI * 2) / count;
  return colors.map((color, idx) => {
    const start = idx * step - Math.PI / 2;
    const end = (idx + 1) * step - Math.PI / 2 + 0.04; // slight overlap eliminates anti-alias hairlines
    const x1 = 40 + Math.cos(start) * r;
    const y1 = 40 + Math.sin(start) * r;
    const x2 = 40 + Math.cos(end) * r;
    const y2 = 40 + Math.sin(end) * r;
    const largeArc = end - start > Math.PI ? 1 : 0;
    return {
      idx,
      color,
      d: `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    };
  });
}

const PRIDE_RING_ARCS: Record<string, ReturnType<typeof buildSegmentedRingArcs>> = {
  'pride-rainbow': buildSegmentedRingArcs([
    '#E40303',
    '#FF8C00',
    '#FFED00',
    '#008026',
    '#24408E',
    '#732982',
  ]),
  'pride-trans': buildSegmentedRingArcs([
    '#5BCEFA',
    '#F5A9B8',
    '#FFFFFF',
    '#F5A9B8',
    '#5BCEFA',
  ]),
  'pride-bi': buildSegmentedRingArcs(['#D60270', '#D60270', '#9B4F96', '#0038A8', '#0038A8']),
  'pride-lesbian': buildSegmentedRingArcs([
    '#D52D00',
    '#EF7627',
    '#FF9A56',
    '#FFFFFF',
    '#D162A4',
    '#A30262',
  ]),
  'pride-nonbinary': buildSegmentedRingArcs(['#FCF434', '#FFFFFF', '#9C59D1', '#2C2C2C']),
  'pride-pan': buildSegmentedRingArcs(['#FF218C', '#FFD800', '#21B1FF']),
};

const PROMO_SEAL_PATH = buildScallopedRingPath(40, 40, 38.5, 34.8, 24);
const EQ_TICKS = Array.from({ length: 24 }, (_, idx) => {
  const deg = idx * 15;
  const rad = ((deg - 90) * Math.PI) / 180;
  const isHot = idx % 4 === 0 || idx === 2 || idx === 14;
  const r1 = 31.2;
  const r2 = isHot ? 37.6 : 35.4;
  return {
    idx,
    x1: 40 + Math.cos(rad) * r1,
    y1: 40 + Math.sin(rad) * r1,
    x2: 40 + Math.cos(rad) * r2,
    y2: 40 + Math.sin(rad) * r2,
    isHot,
  };
});

const SPROCKET_TEETH = Array.from({ length: 6 }, (_, idx) => {
  const deg = idx * 60;
  const rad = ((deg - 90) * Math.PI) / 180;
  return {
    idx,
    deg,
    pinX: 40 + Math.cos(rad) * 35.2,
    pinY: 40 + Math.sin(rad) * 35.2,
    isAccent: idx % 2 === 0,
  };
});

interface AvatarBorderOverlayProps {
  borderId?: AvatarBorderId | null;
  size: number;
  ringColor?: string;
}

/**
 * Pure-SVG Discord-style avatar frame overlay matching LINER's Y2K physical-media identity.
 * Zero AI images, zero unlock gates, non-interactive pointerEvents="none".
 */
export function AvatarBorderOverlay({
  borderId,
  size,
  ringColor,
}: AvatarBorderOverlayProps) {
  const theme = useLinerTheme();
  const uid = useId().replace(/:/g, '');
  const resolved = normalizeAvatarBorderId(borderId);
  const accent = ringColor || theme.colors.accent;

  const holoGrad = `ab-holo-${uid}`;
  const jewelGrad = `ab-jewel-${uid}`;
  const metalGrad = `ab-metal-${uid}`;
  const foilGrad = `ab-foil-${uid}`;
  const laserGrad = `ab-laser-${uid}`;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.overlay]}>
      <Svg width={size} height={size} viewBox="0 0 80 80">
        {resolved === 'none' && (
          <>
            <Circle
              cx={40}
              cy={40}
              r={38.2}
              fill="none"
              stroke={accent}
              strokeWidth={2.4}
            />
            <Circle
              cx={40}
              cy={40}
              r={36}
              fill="none"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth={0.8}
            />
          </>
        )}

        {resolved === 'chrome-holo' && (
          <>
            <Defs>
              <LinearGradient id={holoGrad} x1="6" y1="6" x2="74" y2="74" gradientUnits="userSpaceOnUse">
                <Stop offset="0%" stopColor="#E2E8F0" />
                <Stop offset="25%" stopColor="#67E8F9" />
                <Stop offset="52%" stopColor="#F0ABFC" />
                <Stop offset="78%" stopColor="#FDE047" />
                <Stop offset="100%" stopColor="#94A3B8" />
              </LinearGradient>
            </Defs>
            <Circle
              cx={40}
              cy={40}
              r={34.5}
              fill="none"
              stroke={`url(#${holoGrad})`}
              strokeWidth={7.5}
            />
            <Circle
              cx={40}
              cy={40}
              r={38.2}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={1.1}
              opacity={0.9}
            />
            <Circle
              cx={40}
              cy={40}
              r={30.8}
              fill="none"
              stroke="rgba(15,23,42,0.28)"
              strokeWidth={1}
            />
            <Path
              d="M14 23 A31 31 0 0 1 39 9"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={2.2}
              strokeLinecap="round"
              opacity={0.85}
            />
            <Path
              d={fourPointStar(65, 16, 4.4)}
              fill="#FFFFFF"
              stroke="#0F172A"
              strokeWidth={0.6}
            />
          </>
        )}

        {resolved === 'vinyl-groove' && (
          <>
            <Circle
              cx={40}
              cy={40}
              r={34.5}
              fill="none"
              stroke="#121216"
              strokeWidth={8}
            />
            <Circle cx={40} cy={40} r={38.2} fill="none" stroke="#3F3F46" strokeWidth={1.1} />
            <Circle cx={40} cy={40} r={35.6} fill="none" stroke="#27272A" strokeWidth={0.9} />
            <Circle cx={40} cy={40} r={33.1} fill="none" stroke="#27272A" strokeWidth={0.9} />
            <Circle cx={40} cy={40} r={30.8} fill="none" stroke={accent} strokeWidth={1.5} />
            <Path
              d="M15 24 A30 30 0 0 1 32 11"
              fill="none"
              stroke="rgba(255,255,255,0.26)"
              strokeWidth={1.8}
              strokeLinecap="round"
            />
            {/* Stylized tonearm cue tick at top-right */}
            <Path
              d="M62 11 L69 18 L63 24"
              fill="none"
              stroke="#E4E4E7"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Circle cx={64} cy={17} r={3.4} fill={accent} stroke="#FFFFFF" strokeWidth={1} />
          </>
        )}

        {resolved === 'jewel-tab' && (
          <>
            <Defs>
              <LinearGradient id={jewelGrad} x1="4" y1="4" x2="76" y2="76" gradientUnits="userSpaceOnUse">
                <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
                <Stop offset="45%" stopColor="#CBD5E1" stopOpacity="0.88" />
                <Stop offset="100%" stopColor="#64748B" stopOpacity="0.95" />
              </LinearGradient>
            </Defs>
            <Circle
              cx={40}
              cy={40}
              r={34.5}
              fill="none"
              stroke={`url(#${jewelGrad})`}
              strokeWidth={7}
            />
            <Circle cx={40} cy={40} r={38} fill="none" stroke="#FFFFFF" strokeWidth={1.2} />
            <Circle cx={40} cy={40} r={31} fill="none" stroke="#475569" strokeWidth={1.1} />
            {/* Acrylic hinge tabs */}
            <Rect x={24} y={2} width={8} height={4.5} rx={1.5} fill="#E2E8F0" stroke="#475569" strokeWidth={0.9} />
            <Rect x={48} y={2} width={8} height={4.5} rx={1.5} fill="#E2E8F0" stroke="#475569" strokeWidth={0.9} />
            <Rect x={24} y={73.5} width={8} height={4.5} rx={1.5} fill="#E2E8F0" stroke="#475569" strokeWidth={0.9} />
            <Rect x={48} y={73.5} width={8} height={4.5} rx={1.5} fill="#E2E8F0" stroke="#475569" strokeWidth={0.9} />
            {/* Diagonal polycarbonate glare */}
            <Path
              d="M12 28 A33 33 0 0 1 35 8"
              fill="none"
              stroke="#38BDF8"
              strokeWidth={2}
              strokeLinecap="round"
              opacity={0.75}
            />
          </>
        )}

        {resolved === 'vfd-eq' && (
          <>
            <Circle cx={40} cy={40} r={34.8} fill="none" stroke="#111114" strokeWidth={8.2} />
            <Circle cx={40} cy={40} r={38.5} fill="none" stroke="#3F3F46" strokeWidth={1} />
            <Circle cx={40} cy={40} r={30.7} fill="none" stroke="#27272A" strokeWidth={1} />
            {EQ_TICKS.map((tk) => (
              <Line
                key={tk.idx}
                x1={tk.x1}
                y1={tk.y1}
                x2={tk.x2}
                y2={tk.y2}
                stroke={tk.isHot ? '#FF5436' : '#FBBF24'}
                strokeWidth={tk.isHot ? 2.1 : 1.5}
                strokeLinecap="round"
              />
            ))}
          </>
        )}

        {resolved === 'cassette-spool' && (
          <>
            <Defs>
              <LinearGradient id={metalGrad} x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
                <Stop offset="0%" stopColor="#F1F5F9" />
                <Stop offset="50%" stopColor="#94A3B8" />
                <Stop offset="100%" stopColor="#475569" />
              </LinearGradient>
            </Defs>
            <Circle
              cx={40}
              cy={40}
              r={34.5}
              fill="none"
              stroke={`url(#${metalGrad})`}
              strokeWidth={7.2}
            />
            <Circle cx={40} cy={40} r={38.1} fill="none" stroke="#1E293B" strokeWidth={1.1} />
            <Circle cx={40} cy={40} r={30.8} fill="none" stroke="#1E293B" strokeWidth={1.1} />
            {SPROCKET_TEETH.map((t) => (
              <G key={t.idx}>
                <Rect
                  x={38.1}
                  y={1.8}
                  width={3.8}
                  height={6}
                  rx={1}
                  fill="#0F172A"
                  transform={`rotate(${t.deg} 40 40)`}
                />
                <Circle
                  cx={t.pinX}
                  cy={t.pinY}
                  r={1.7}
                  fill={t.isAccent ? accent : '#F8FAFC'}
                />
              </G>
            ))}
          </>
        )}

        {resolved === 'laser-orb' && (
          <>
            <Defs>
              <LinearGradient id={laserGrad} x1="8" y1="8" x2="72" y2="72" gradientUnits="userSpaceOnUse">
                <Stop offset="0%" stopColor="#2D5BFF" />
                <Stop offset="50%" stopColor="#38BDF8" />
                <Stop offset="100%" stopColor="#818CF8" />
              </LinearGradient>
            </Defs>
            <Circle
              cx={40}
              cy={40}
              r={32.2}
              fill="none"
              stroke={`url(#${laserGrad})`}
              strokeWidth={3.2}
            />
            <Ellipse
              cx={40}
              cy={40}
              rx={38}
              ry={26}
              fill="none"
              stroke="#38BDF8"
              strokeWidth={1.8}
              transform="rotate(-28 40 40)"
              opacity={0.9}
            />
            <Ellipse
              cx={40}
              cy={40}
              rx={38}
              ry={24}
              fill="none"
              stroke="#2D5BFF"
              strokeWidth={1.5}
              transform="rotate(32 40 40)"
              opacity={0.75}
            />
            <Path d={fourPointStar(67, 18, 4.6)} fill="#38BDF8" stroke="#FFFFFF" strokeWidth={0.7} />
            <Path d={fourPointStar(13, 62, 3.8)} fill="#FFFFFF" stroke="#2D5BFF" strokeWidth={0.7} />
          </>
        )}

        {resolved === 'promo-seal' && (
          <>
            <Defs>
              <LinearGradient id={foilGrad} x1="8" y1="6" x2="72" y2="74" gradientUnits="userSpaceOnUse">
                <Stop offset="0%" stopColor="#FEF08A" />
                <Stop offset="45%" stopColor="#F59E0B" />
                <Stop offset="100%" stopColor="#D97706" />
              </LinearGradient>
            </Defs>
            <Path
              d={PROMO_SEAL_PATH}
              fill="none"
              stroke={`url(#${foilGrad})`}
              strokeWidth={5.2}
              strokeLinejoin="round"
            />
            <Circle
              cx={40}
              cy={40}
              r={31.2}
              fill="none"
              stroke="#78350F"
              strokeWidth={1.2}
            />
            <Polygon
              points="40,2.5 41.8,6.8 46.2,7 42.7,9.8 43.9,14.2 40,11.6 36.1,14.2 37.3,9.8 33.8,7 38.2,6.8"
              fill={accent}
              stroke="#FFFBEB"
              strokeWidth={0.7}
            />
            <Circle cx={68} cy={58} r={2.2} fill={accent} stroke="#FFFBEB" strokeWidth={0.7} />
            <Circle cx={12} cy={58} r={2.2} fill={accent} stroke="#FFFBEB" strokeWidth={0.7} />
          </>
        )}

        {resolved in PRIDE_RING_ARCS && (
          <>
            {PRIDE_RING_ARCS[resolved].map((seg) => (
              <Path
                key={seg.idx}
                d={seg.d}
                fill="none"
                stroke={seg.color}
                strokeWidth={7.4}
              />
            ))}
            {/* Glossy Y2K acrylic rim + inner bevel + sparkle */}
            <Circle
              cx={40}
              cy={40}
              r={38.2}
              fill="none"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth={1.1}
            />
            <Circle
              cx={40}
              cy={40}
              r={30.8}
              fill="none"
              stroke="rgba(15,23,42,0.28)"
              strokeWidth={1}
            />
            <Path
              d="M15 23 A31 31 0 0 1 38 9"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={2}
              strokeLinecap="round"
              opacity={0.72}
            />
            <Path
              d={fourPointStar(66, 15, 4.1)}
              fill="#FFFFFF"
              stroke="rgba(15,23,42,0.45)"
              strokeWidth={0.6}
            />
          </>
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

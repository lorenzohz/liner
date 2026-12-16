import { Platform } from 'react-native';
import type { ResolvedThemeMode } from '@/types/liner';

export interface LinerTheme {
  mode: ResolvedThemeMode;
  isDark: boolean;
  colors: {
    bg: string;
    bgElevated: string;
    surface: string;
    surfaceAlt: string;
    border: string;
    borderStrong: string;
    text: string;
    muted: string;
    accent: string;
    accentText: string;
    accentSoft: string;
    foil: string;
    foilText: string;
    chromeLight: string;
    chromeMid: string;
    chromeDark: string;
    spotify: string;
    success: string;
    warning: string;
    danger: string;
    dotColor: string;
    tabBarBg: string;
  };
  fonts: {
    mono: string;
    sans: string;
  };
  radius: {
    sm: number;
    md: number;
    lg: number;
    xl: number;
    pill: number;
  };
}

const monoFont = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
}) as string;

const sansFont = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
}) as string;

export const ACRYLIC_THEME: LinerTheme = {
  mode: 'acrylic',
  isDark: false,
  colors: {
    bg: '#F5F4F0',
    bgElevated: '#ECEAE3',
    surface: '#FFFFFF',
    surfaceAlt: '#EAE8E1',
    border: '#D5D2C9',
    borderStrong: '#B8B4A8',
    text: '#151412',
    muted: '#615E57',
    accent: '#E83A1E', // Signal Vermilion
    accentText: '#FFFFFF',
    accentSoft: 'rgba(232, 58, 30, 0.11)',
    foil: '#F59E0B', // Warm Amber Foil
    foilText: '#271400',
    chromeLight: '#F8FAFC',
    chromeMid: '#CBD5E1',
    chromeDark: '#64748B',
    spotify: '#1DB954',
    success: '#16A34A',
    warning: '#D97706',
    danger: '#DC2626',
    dotColor: 'rgba(21, 20, 18, 0.08)',
    tabBarBg: 'rgba(245, 244, 240, 0.96)',
  },
  fonts: {
    mono: monoFont,
    sans: sansFont,
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 22,
    pill: 999,
  },
};

export const MIDNIGHT_THEME: LinerTheme = {
  mode: 'midnight',
  isDark: true,
  colors: {
    bg: '#0C0C0E',
    bgElevated: '#131317',
    surface: '#16161A',
    surfaceAlt: '#212127',
    border: '#31313B',
    borderStrong: '#464654',
    text: '#F6F4EF',
    muted: '#99979E',
    accent: '#FF5436', // Luminous Signal Vermilion
    accentText: '#FFFFFF',
    accentSoft: 'rgba(255, 84, 54, 0.18)',
    foil: '#FBBF24', // VFD Amber
    foilText: '#1F1200',
    chromeLight: '#E2E8F0',
    chromeMid: '#94A3B8',
    chromeDark: '#475569',
    spotify: '#1DB954',
    success: '#22C55E',
    warning: '#FBBF24',
    danger: '#F87171',
    dotColor: 'rgba(255, 255, 255, 0.07)',
    tabBarBg: 'rgba(14, 14, 18, 0.96)',
  },
  fonts: {
    mono: monoFont,
    sans: sansFont,
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 22,
    pill: 999,
  },
};

export const ADVANCED_ACCENT_SWATCHES = [
  { id: 'vermilion', label: 'Signal Vermilion', hex: '#E83A1E' },
  { id: 'cobalt', label: 'Cobalt Laser', hex: '#2D5BFF' },
  { id: 'mint', label: 'Phosphor Mint', hex: '#10B981' },
  { id: 'iris', label: 'Optical Iris', hex: '#7C3AED' },
  { id: 'amber', label: 'VFD Amber', hex: '#F59E0B' },
] as const;

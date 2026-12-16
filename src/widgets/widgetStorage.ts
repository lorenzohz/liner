import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export type WidgetSurfaceTheme = 'acrylic' | 'midnight' | 'chrome';

export interface WidgetThemeConfig {
  surface: WidgetSurfaceTheme;
  accent: string;
}

export interface WidgetRecentItem {
  id: string;
  title: string;
  artist: string;
  format: 'LP' | 'CD';
  reason?: string;
}

export interface WidgetActivityItem {
  id: string;
  actorHandle: string;
  summary: string;
  timeLabel: string;
  unread: boolean;
}

export interface LinerWidgetSnapshot {
  theme: WidgetThemeConfig;
  recentItems: WidgetRecentItem[];
  activityItems: WidgetActivityItem[];
  unreadCount: number;
  updatedAtIso: string;
}

const WIDGET_SNAPSHOT_KEY = 'liner-widget-snapshot-v1';

export const WIDGET_ACCENT_PRESETS: { id: string; hex: string; label: string }[] = [
  { id: 'vermilion', hex: '#E83A1E', label: 'Vermilion' },
  { id: 'amber', hex: '#D97706', label: 'VFD Amber' },
  { id: 'cobalt', hex: '#2563EB', label: 'Cobalt' },
  { id: 'emerald', hex: '#059669', label: 'Emerald' },
  { id: 'violet', hex: '#7C3AED', label: 'Violet' },
  { id: 'rose', hex: '#E11D48', label: 'Rose' },
];

export const DEFAULT_WIDGET_THEME: WidgetThemeConfig = {
  surface: 'midnight',
  accent: '#E83A1E',
};

export function getWidgetPalette(theme: WidgetThemeConfig) {
  if (theme.surface === 'acrylic') {
    return {
      bg: '#F5F4F0' as const,
      card: '#FFFFFF' as const,
      border: '#E2DFD7' as const,
      text: '#151412' as const,
      muted: '#66635B' as const,
      accent: theme.accent || '#E83A1E',
      accentText: '#FFFFFF' as const,
    };
  }
  if (theme.surface === 'chrome') {
    return {
      bg: '#E4E7EC' as const,
      card: '#F8FAFC' as const,
      border: '#CBD5E1' as const,
      text: '#0F172A' as const,
      muted: '#475569' as const,
      accent: theme.accent || '#E83A1E',
      accentText: '#FFFFFF' as const,
    };
  }
  return {
    bg: '#0C0C0E' as const,
    card: '#16161B' as const,
    border: '#27272E' as const,
    text: '#F5F4F0' as const,
    muted: '#98968E' as const,
    accent: theme.accent || '#FF5436',
    accentText: '#FFFFFF' as const,
  };
}

export const EMPTY_WIDGET_SNAPSHOT: LinerWidgetSnapshot = {
  theme: DEFAULT_WIDGET_THEME,
  recentItems: [],
  activityItems: [],
  unreadCount: 0,
  updatedAtIso: new Date(0).toISOString(),
};

export async function loadWidgetSnapshot(): Promise<LinerWidgetSnapshot> {
  try {
    const raw = await AsyncStorage.getItem(WIDGET_SNAPSHOT_KEY);
    if (!raw) return EMPTY_WIDGET_SNAPSHOT;
    const parsed = JSON.parse(raw) as Partial<LinerWidgetSnapshot>;
    return {
      theme: {
        surface:
          parsed.theme?.surface === 'acrylic' ||
          parsed.theme?.surface === 'chrome' ||
          parsed.theme?.surface === 'midnight'
            ? parsed.theme.surface
            : DEFAULT_WIDGET_THEME.surface,
        accent:
          typeof parsed.theme?.accent === 'string' && parsed.theme.accent.startsWith('#')
            ? parsed.theme.accent
            : DEFAULT_WIDGET_THEME.accent,
      },
      recentItems: Array.isArray(parsed.recentItems) ? parsed.recentItems.slice(0, 5) : [],
      activityItems: Array.isArray(parsed.activityItems) ? parsed.activityItems.slice(0, 4) : [],
      unreadCount: typeof parsed.unreadCount === 'number' ? parsed.unreadCount : 0,
      updatedAtIso:
        typeof parsed.updatedAtIso === 'string'
          ? parsed.updatedAtIso
          : new Date().toISOString(),
    };
  } catch {
    return EMPTY_WIDGET_SNAPSHOT;
  }
}

export async function saveWidgetSnapshot(
  partial: Partial<Omit<LinerWidgetSnapshot, 'updatedAtIso'>>
): Promise<LinerWidgetSnapshot> {
  const prev = await loadWidgetSnapshot();
  const next: LinerWidgetSnapshot = {
    theme: partial.theme ?? prev.theme,
    recentItems: partial.recentItems ?? prev.recentItems,
    activityItems: partial.activityItems ?? prev.activityItems,
    unreadCount: partial.unreadCount ?? prev.unreadCount,
    updatedAtIso: new Date().toISOString(),
  };
  try {
    await AsyncStorage.setItem(WIDGET_SNAPSHOT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  await requestLinerWidgetsRefresh(next);
  return next;
}

export async function saveWidgetTheme(theme: WidgetThemeConfig): Promise<LinerWidgetSnapshot> {
  return saveWidgetSnapshot({ theme });
}

export async function requestLinerWidgetsRefresh(
  snapshotOverride?: LinerWidgetSnapshot
): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const snapshot = snapshotOverride ?? (await loadWidgetSnapshot());
    const [{ requestWidgetUpdate }, { LinerRecentWidget }, { LinerActivityWidget }] =
      await Promise.all([
        import('react-native-android-widget'),
        import('@/widgets/LinerRecentWidget'),
        import('@/widgets/LinerActivityWidget'),
      ]);

    await Promise.all([
      requestWidgetUpdate({
        widgetName: 'LinerRecent',
        renderWidget: (info) =>
          LinerRecentWidget({
            snapshot,
            width: info.width,
            height: info.height,
          }),
      }),
      requestWidgetUpdate({
        widgetName: 'LinerActivity',
        renderWidget: (info) =>
          LinerActivityWidget({
            snapshot,
            width: info.width,
            height: info.height,
          }),
      }),
    ]);
  } catch {
    // Safe no-op in Expo Go or environments without native Android widget module
  }
}

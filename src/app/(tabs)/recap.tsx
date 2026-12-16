import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { IconLock, IconMoon, IconSparkle, IconSun } from '@/components/icons/LinerIcons';
import { LinerHeader } from '@/components/layout/LinerHeader';
import { getContrastTextForHex, RecapCardCanvas } from '@/components/recap/RecapCardCanvas';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { useTranslation } from '@/i18n/useTranslation';
import { useAudioPreview } from '@/services/audio/AudioPreviewProvider';
import { resolveCatalogItem, useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import { ADVANCED_ACCENT_SWATCHES } from '@/theme/tokens';
import type { CatalogItem, CoverSeed, RecapConfig, RecapFinish, RecapPreset, RecapRatio } from '@/types/liner';

const SEED_PALETTES: Record<CoverSeed, [string, string, string]> = {
  amber: ['#F59E0B', '#D97706', '#451A03'],
  horizon: ['#38BDF8', '#6366F1', '#0F172A'],
  chrome: ['#F8FAFC', '#94A3B8', '#1E293B'],
  mint: ['#34D399', '#059669', '#064E3B'],
  velvet: ['#F472B6', '#9333EA', '#1E1B4B'],
  vermilion: ['#FF5436', '#E83A1E', '#270904'],
  cobalt: ['#60A5FA', '#2D5BFF', '#0F172A'],
  noir: ['#52525B', '#27272A', '#09090B'],
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(0, lines[maxLines - 1].length - 1))}…`;
  }
  return lines;
}

async function loadImageForCanvas(url?: string): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function renderRecapToWebPngBlob(params: {
  config: RecapConfig;
  handle: string;
  title: string;
  topItems: { item: CatalogItem; rating: number | null; format: 'vinyl' | 'cd' }[];
  spotlightReview?: { text: string; albumTitle: string; rating: number | null };
  totalLogged: number;
  totalReviews: number;
  avgRating: number;
  labels: {
    spinReceipt: string;
    member: string;
    noteOfMonth: string;
    shelvedItems: string;
    linerNotes: string;
    avgRating: string;
    heavyRotation: string;
    onLiner: string;
    shelvedShort: string;
    notesBadge: string;
    avgBadge: string;
    logBadge: string;
    noReleases: string;
  };
}): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const { config, handle, title, topItems, spotlightReview, totalLogged, totalReviews, avgRating, labels } = params;
  const isStory = config.ratio === 'story';
  const W = 1080;
  const H = isStory ? 1920 : 1080;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const accent = config.customAccent || (config.finish === 'midnight' ? '#FF5436' : '#E83A1E');
  const accentFg = getContrastTextForHex(accent);
  const isReceipt = config.preset === 'receipt';

  const palette = isReceipt
    ? { bg: '#FFFDF5', surface: '#F4F4F5', border: '#151412', text: '#151412', muted: '#52525B' }
    : config.finish === 'acrylic'
      ? { bg: '#F5F4F0', surface: '#FFFFFF', border: '#D5D2C9', text: '#151412', muted: '#615E57' }
      : config.finish === 'chrome'
        ? { bg: '#E2E8F0', surface: 'rgba(255,255,255,0.85)', border: '#94A3B8', text: '#0F172A', muted: '#475569' }
        : { bg: '#0C0C0E', surface: '#16161A', border: '#31313B', text: '#F6F4EF', muted: '#99979E' };

  // Card Background
  if (!isReceipt && config.finish === 'chrome') {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#F1F5F9');
    grad.addColorStop(0.28, '#E0F2FE');
    grad.addColorStop(0.56, '#FCE7F3');
    grad.addColorStop(0.82, '#FEF3C7');
    grad.addColorStop(1, '#CBD5E1');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = palette.bg;
  }
  ctx.fillRect(0, 0, W, H);

  if (!isReceipt && config.showDotGrid) {
    ctx.fillStyle = config.finish === 'midnight' ? 'rgba(255,255,255,0.1)' : 'rgba(21,20,18,0.1)';
    for (let y = 72; y < H; y += 112) {
      for (let x = 68; x < W; x += 112) {
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const loadedCovers = await Promise.all(topItems.slice(0, 4).map((e) => loadImageForCanvas(e.item.coverUrl)));

  const drawCoverTile = (item: CatalogItem, img: HTMLImageElement | null, x: number, y: number, size: number, radius: number) => {
    ctx.save();
    drawRoundedRect(ctx, x, y, size, size, radius);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, x, y, size, size);
    } else {
      const [c1, c2, c3] = SEED_PALETTES[item.coverSeed] || SEED_PALETTES.amber;
      const g = ctx.createLinearGradient(x, y, x + size, y + size);
      g.addColorStop(0, c1);
      g.addColorStop(0.55, c2);
      g.addColorStop(1, c3);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, size, size);
    }
    ctx.restore();
  };

  const pad = isStory ? 84 : 64;
  const topY = isStory ? 248 : 64; // Clears Instagram Story top bar in 9:16 mode
  const bottomY = isStory ? H - 290 : H - 72; // Clears Instagram Story bottom reply bar in 9:16 mode

  // Header
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(pad + 34, topY + 34, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.bg;
  ctx.beginPath();
  ctx.arc(pad + 34, topY + 34, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.text;
  ctx.font = '900 42px monospace';
  ctx.fillText('LINER', pad + 88, topY + 49);

  if (isReceipt) {
    ctx.textAlign = 'center';
    ctx.font = '800 30px monospace';
    ctx.fillText(`${title} · ${labels.spinReceipt}`, W / 2, topY + 125);
    ctx.fillStyle = palette.muted;
    ctx.font = '700 24px monospace';
    ctx.fillText(labels.member, W / 2, topY + 168);
    ctx.textAlign = 'left';

    let y = topY + 230;
    if (topItems.length === 0) {
      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'center';
      ctx.fillText(labels.noReleases, W / 2, y + 60);
      ctx.textAlign = 'left';
    } else {
      topItems.slice(0, 4).forEach((entry, idx) => {
        ctx.fillStyle = palette.text;
        ctx.font = '700 30px monospace';
        const fmt = entry.item.kind === 'album' ? 'LP' : 'CD';
        const line = `0${idx + 1}. ${entry.item.title.toUpperCase()} [${fmt}]`;
        ctx.fillText(line.slice(0, 34), pad, y);
        ctx.fillStyle = accent;
        ctx.textAlign = 'right';
        ctx.fillText(entry.rating !== null ? `${entry.rating.toFixed(1)}★` : labels.logBadge, W - pad, y);
        ctx.textAlign = 'left';
        y += 66;
      });
    }

    if (config.showQuote && spotlightReview) {
      y += 24;
      drawRoundedRect(ctx, pad, y, W - pad * 2, isStory ? 260 : 180, 20);
      ctx.fillStyle = '#F4F4F5';
      ctx.fill();
      ctx.strokeStyle = '#A1A1AA';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.font = '800 24px monospace';
      ctx.fillText(labels.noteOfMonth, pad + 28, y + 48);

      ctx.fillStyle = '#27272A';
      ctx.font = '600 27px monospace';
      const qLines = wrapCanvasText(ctx, `“${spotlightReview.text}”`, W - pad * 2 - 56, 4);
      qLines.forEach((ln, i) => ctx.fillText(ln, pad + 28, y + 96 + i * 38));
    }

    if (config.showStats) {
      const sy = bottomY - 210;
      const rows: [string, string][] = [
        [labels.shelvedItems, String(totalLogged)],
        [labels.linerNotes, String(totalReviews)],
        [labels.avgRating, `${avgRating.toFixed(1)} ★`],
      ];
      rows.forEach(([k, v], idx) => {
        const ry = sy + idx * 50;
        ctx.fillStyle = palette.muted;
        ctx.font = '600 25px monospace';
        ctx.fillText(k, pad, ry);
        ctx.fillStyle = palette.text;
        ctx.font = '800 27px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(v, W - pad, ry);
        ctx.textAlign = 'left';
      });
    }

    ctx.fillStyle = palette.muted;
    ctx.font = '700 24px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`LINER.APP/@${handle.toUpperCase()}`, W / 2, bottomY);
    ctx.textAlign = 'left';
  } else {
    // Title pill (omitted on All Time unless user sets a custom title)
    if (!(config.periodKey === 'all' && !config.customTitle.trim())) {
      ctx.font = '800 26px monospace';
      const titleW = Math.min(500, ctx.measureText(title).width + 44);
      drawRoundedRect(ctx, W - pad - titleW, topY + 8, titleW, 52, 26);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.fillStyle = accentFg;
      ctx.textAlign = 'center';
      ctx.fillText(title, W - pad - titleW / 2, topY + 42);
      ctx.textAlign = 'left';
    }

    let cursorY = topY + 114;

    if (config.preset === 'shelfie') {
      const tileW = (W - pad * 2 - 24) / 2;
      const tileH = isStory ? 350 : 300;
      if (topItems.length === 0) {
        ctx.fillStyle = palette.muted;
        ctx.font = '700 32px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(labels.noReleases, W / 2, cursorY + 140);
        ctx.textAlign = 'left';
      } else {
        topItems.slice(0, 4).forEach((entry, idx) => {
          const col = idx % 2;
          const row = Math.floor(idx / 2);
          const tx = pad + col * (tileW + 28);
          const ty = cursorY + row * (tileH + 24);
          drawRoundedRect(ctx, tx, ty, tileW, tileH, 24);
          ctx.fillStyle = palette.surface;
          ctx.fill();
          ctx.strokeStyle = palette.border;
          ctx.lineWidth = 3;
          ctx.stroke();

          const coverSz = Math.min(tileW - 40, tileH - 86);
          drawCoverTile(entry.item, loadedCovers[idx], tx + (tileW - coverSz) / 2, ty + 20, coverSz, 14);
          ctx.fillStyle = palette.text;
          ctx.font = '800 24px monospace';
          ctx.fillText(entry.item.title.slice(0, 18), tx + 20, ty + tileH - 26);
          ctx.fillStyle = accent;
          ctx.textAlign = 'right';
          ctx.fillText(
            entry.rating !== null ? `${entry.rating.toFixed(1)}★` : labels.logBadge,
            tx + tileW - 20,
            ty + tileH - 26
          );
          ctx.textAlign = 'left';
        });
      }
      cursorY += tileH * 2 + 64;
    } else {
      // Preset 1: Locked Vinyl LP for albums, CD Jewel Case for songs
      const heroEntry = topItems[0];
      const heroItem = heroEntry?.item;
      const heroIsVinyl = heroItem ? heroItem.kind === 'album' : true;
      const heroSize = isStory ? 380 : 280;
      const heroX = W / 2 - heroSize * 0.72;
      const heroY = cursorY + 16;
      const discCenterX = heroX + heroSize * 1.05;
      const discCenterY = heroY + heroSize / 2;
      const discR = heroSize * 0.46;

      if (heroIsVinyl) {
        ctx.fillStyle = '#0E0F13';
        ctx.beginPath();
        ctx.arc(discCenterX, discCenterY, discR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(discCenterX, discCenterY, discR * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#09090B';
        ctx.beginPath();
        ctx.arc(discCenterX, discCenterY, discR * 0.08, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const cdGrad = ctx.createLinearGradient(
          discCenterX - discR,
          discCenterY - discR,
          discCenterX + discR,
          discCenterY + discR
        );
        cdGrad.addColorStop(0, '#E2E8F0');
        cdGrad.addColorStop(0.3, '#A5F3FC');
        cdGrad.addColorStop(0.6, '#F5D0FE');
        cdGrad.addColorStop(1, '#FEF08A');
        ctx.fillStyle = cdGrad;
        ctx.beginPath();
        ctx.arc(discCenterX, discCenterY, discR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.bg;
        ctx.beginPath();
        ctx.arc(discCenterX, discCenterY, discR * 0.14, 0, Math.PI * 2);
        ctx.fill();
      }

      if (heroItem) {
        drawCoverTile(heroItem, loadedCovers[0], heroX, heroY, heroSize, 16);
      } else {
        drawRoundedRect(ctx, heroX, heroY, heroSize, heroSize, 16);
        ctx.fillStyle = palette.surface;
        ctx.fill();
      }

      cursorY = heroY + heroSize + 44;

      // Top 3 tracklist box
      const boxH = isStory ? 220 : 175;
      drawRoundedRect(ctx, pad, cursorY, W - pad * 2, boxH, 24);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 3;
      ctx.stroke();

      if (topItems.length === 0) {
        ctx.fillStyle = palette.muted;
        ctx.font = '700 28px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(labels.noReleases, W / 2, cursorY + boxH / 2 + 10);
        ctx.textAlign = 'left';
      } else {
        topItems.slice(0, 3).forEach((entry, idx) => {
          const ry = cursorY + 58 + idx * (isStory ? 60 : 48);
          ctx.fillStyle = palette.text;
          ctx.font = '700 30px monospace';
          ctx.fillText(`0${idx + 1}. ${entry.item.title}`.slice(0, 32), pad + 32, ry);
          ctx.fillStyle = accent;
          ctx.textAlign = 'right';
          ctx.fillText(
            entry.rating !== null ? `${entry.rating.toFixed(1)}★` : labels.logBadge,
            W - pad - 32,
            ry
          );
          ctx.textAlign = 'left';
        });
      }

      cursorY += boxH + 34;
    }

    if (config.showQuote && spotlightReview && (isStory || config.preset !== 'shelfie')) {
      const qBoxH = isStory ? 210 : 140;
      if (cursorY + qBoxH < bottomY - 96) {
        drawRoundedRect(ctx, pad, cursorY, W - pad * 2, qBoxH, 24);
        ctx.fillStyle = palette.surface;
        ctx.fill();
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = palette.text;
        ctx.font = 'italic 26px sans-serif';
        const qLines = wrapCanvasText(ctx, `“${spotlightReview.text}”`, W - pad * 2 - 56, isStory ? 3 : 2);
        qLines.forEach((ln, i) => ctx.fillText(ln, pad + 28, cursorY + 48 + i * 36));

        ctx.fillStyle = accent;
        ctx.font = '700 22px monospace';
        ctx.fillText(
          `— ${spotlightReview.albumTitle}${spotlightReview.rating !== null ? ` · ${spotlightReview.rating.toFixed(1)}★` : ''}`,
          pad + 28,
          cursorY + qBoxH - 24
        );
      }
    }

    // Footer stickers & stats (inside Instagram safe zone)
    if (config.showStickers) {
      ctx.font = '900 22px monospace';
      const b1W = ctx.measureText(labels.notesBadge).width + 40;
      drawRoundedRect(ctx, pad, bottomY - 92, b1W, 46, 23);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.fillStyle = accentFg;
      ctx.fillText(labels.notesBadge, pad + 20, bottomY - 62);

      const b2W = ctx.measureText(labels.avgBadge).width + 40;
      drawRoundedRect(ctx, pad + b1W + 16, bottomY - 92, b2W, 46, 23);
      ctx.fillStyle = '#FBBF24';
      ctx.fill();
      ctx.fillStyle = '#1F1200';
      ctx.fillText(labels.avgBadge, pad + b1W + 36, bottomY - 62);
    }

    ctx.fillStyle = palette.muted;
    ctx.font = '700 24px monospace';
    ctx.fillText(labels.onLiner, pad, bottomY);
    if (config.showStats) {
      ctx.textAlign = 'right';
      ctx.fillText(labels.shelvedShort, W - pad, bottomY);
      ctx.textAlign = 'left';
    }
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 1);
  });
}

function parseMonthKey(key: string): Date {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return new Date();
  return new Date(y, m - 1, 1);
}

function toLocalMonthKey(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return /^\d{4}-\d{2}/.test(iso) ? iso.slice(0, 7) : null;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function RecapScreen() {
  const theme = useLinerTheme();
  const { t, formatMonthYear } = useTranslation();
  const { isDesktop } = useResponsiveLayout();
  const audio = useAudioPreview();
  const shotRef = useRef<React.ComponentRef<typeof View> | null>(null);

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const profile = useLinerStore((s) => s.profile);
  const catalog = useLinerStore((s) => s.catalog);
  const itemIdAliases = useLinerStore((s) => s.itemIdAliases);
  const reviews = useLinerStore((s) => s.reviews);
  const collections = useLinerStore((s) => s.collections);
  const recapConfig = useLinerStore((s) => s.recapConfig);
  const resolveDefaultFormat = useLinerStore((s) => s.resolveDefaultFormat);
  const updateRecapConfig = useLinerStore((s) => s.updateRecapConfig);

  const ownReviews = useMemo(() => reviews.filter((r) => r.isOwn), [reviews]);

  const currentMonthKey = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const periodOptions = useMemo(() => {
    const monthSet = new Set<string>([currentMonthKey]);
    for (const r of ownReviews) {
      const localKey = toLocalMonthKey(r.createdAtIso);
      if (localKey) {
        monthSet.add(localKey);
      }
    }
    const sortedMonths = Array.from(monthSet).sort((a, b) => (a < b ? 1 : -1));
    return [
      ...sortedMonths.map((key) => ({
        key,
        label: formatMonthYear(parseMonthKey(key)),
      })),
      { key: 'all', label: t('recap.allTime') },
    ];
  }, [ownReviews, currentMonthKey, formatMonthYear, t]);

  const activePeriodKey = recapConfig.periodKey || currentMonthKey;
  const activePeriodLabel =
    periodOptions.find((p) => p.key === activePeriodKey)?.label ||
    (activePeriodKey === 'all' ? t('recap.allTime') : formatMonthYear(parseMonthKey(activePeriodKey)));

  const activeMediaFilter = recapConfig.mediaFilter || 'all';

  const periodReviews = useMemo(() => {
    const byPeriod =
      activePeriodKey === 'all'
        ? ownReviews
        : ownReviews.filter((r) => toLocalMonthKey(r.createdAtIso) === activePeriodKey);
    if (activeMediaFilter === 'all') return byPeriod;
    return byPeriod.filter((r) => {
      const item = resolveCatalogItem(catalog, itemIdAliases, r.itemId);
      return item?.kind === activeMediaFilter;
    });
  }, [ownReviews, activePeriodKey, activeMediaFilter, catalog, itemIdAliases]);

  const includePrivateCollections = recapConfig.includePrivateCollections !== false;
  const allowPrivateSpotlight = Boolean(recapConfig.allowPrivateSpotlight);

  const periodCandidateItems = useMemo(() => {
    const seen = new Set<string>();
    const out: { item: CatalogItem; rating: number | null; format: 'vinyl' | 'cd' }[] = [];

    if (activePeriodKey === 'all') {
      for (const id of profile.topFourItemIds) {
        const item = resolveCatalogItem(catalog, itemIdAliases, id);
        if (!item || seen.has(item.id)) continue;
        if (activeMediaFilter !== 'all' && item.kind !== activeMediaFilter) continue;
        seen.add(item.id);
        const rev = ownReviews.find(
          (r) => r.itemId === item.id || itemIdAliases[r.itemId] === item.id
        );
        out.push({
          item,
          rating: rev?.rating ?? null,
          format: resolveDefaultFormat(item.kind),
        });
      }
    }

    const sorted = [...periodReviews].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
    for (const r of sorted) {
      const item = resolveCatalogItem(catalog, itemIdAliases, r.itemId);
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        out.push({
          item,
          rating: r.rating,
          format: resolveDefaultFormat(item.kind),
        });
        if (out.length >= 12) break;
      }
    }
    return out;
  }, [
    activePeriodKey,
    activeMediaFilter,
    profile.topFourItemIds,
    catalog,
    itemIdAliases,
    ownReviews,
    periodReviews,
    resolveDefaultFormat,
  ]);

  const topItems = useMemo(() => {
    if (periodCandidateItems.length === 0) return [];
    const featuredId = recapConfig.featuredItemId;
    if (featuredId) {
      const match = periodCandidateItems.find((e) => e.item.id === featuredId);
      if (match) {
        return [
          match,
          ...periodCandidateItems.filter((e) => e.item.id !== featuredId).slice(0, 3),
        ];
      }
    }
    return periodCandidateItems.slice(0, 4);
  }, [periodCandidateItems, recapConfig.featuredItemId]);

  const realAvgRating = useMemo(() => {
    const scored = periodReviews.filter((r) => r.rating !== null);
    if (scored.length === 0) return 0;
    return scored.reduce((acc, r) => acc + (r.rating ?? 0), 0) / scored.length;
  }, [periodReviews]);

  const realShelvedCount = useMemo(() => {
    if (activePeriodKey !== 'all') {
      return new Set(periodReviews.map((r) => r.itemId)).size;
    }
    const ids = new Set<string>(profile.topFourItemIds);
    periodReviews.forEach((r) => ids.add(r.itemId));
    collections
      .filter((c) => includePrivateCollections || c.isPublic)
      .forEach((c) => c.itemIds.forEach((id) => ids.add(id)));
    return ids.size;
  }, [activePeriodKey, periodReviews, profile.topFourItemIds, collections, includePrivateCollections]);

  // Exclude 'diary' and by default 'friends' reviews unless explicitly enabled by user
  const quotableReviews = useMemo(
    () =>
      periodReviews.filter((r) => {
        if (!r.body.trim()) return false;
        if (!resolveCatalogItem(catalog, itemIdAliases, r.itemId)) return false;
        if (r.privacy === 'public') return true;
        return allowPrivateSpotlight;
      }),
    [periodReviews, catalog, itemIdAliases, allowPrivateSpotlight]
  );

  const activeSpotlight = useMemo(() => {
    const found =
      quotableReviews.find((r) => r.id === recapConfig.spotlightReviewId) || quotableReviews[0];
    if (!found) return undefined;
    const item = resolveCatalogItem(catalog, itemIdAliases, found.itemId);
    return {
      id: found.id,
      privacy: found.privacy,
      text: found.body,
      albumTitle: item?.title || 'LINER',
      rating: found.rating,
    };
  }, [quotableReviews, recapConfig.spotlightReviewId, catalog, itemIdAliases]);

  const cycleSpotlightQuote = () => {
    if (quotableReviews.length <= 1) return;
    const curIdx = quotableReviews.findIndex((r) => r.id === activeSpotlight?.id);
    const next = quotableReviews[(curIdx + 1) % quotableReviews.length];
    updateRecapConfig({ spotlightReviewId: next.id });
  };

  const isPeriodEmpty = topItems.length === 0 && periodReviews.length === 0;

  const handleExportShare = async () => {
    if (exporting) return;
    setExporting(true);
    setExportStatus(null);

    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }

    try {
      if (Platform.OS === 'web') {
        const displayTitle = (recapConfig.customTitle.trim() || activePeriodLabel).toUpperCase();
        const blob = await renderRecapToWebPngBlob({
          config: recapConfig,
          handle: profile.handle,
          title: displayTitle,
          topItems,
          spotlightReview: activeSpotlight,
          totalLogged: realShelvedCount,
          totalReviews: periodReviews.length,
          avgRating: realAvgRating,
          labels: {
            spinReceipt: t('recap.canvasSpinReceipt'),
            member: t('recap.canvasMember', { handle: profile.handle.toUpperCase() }),
            noteOfMonth: t('recap.canvasNoteOfMonth'),
            shelvedItems: t('recap.canvasShelvedItems'),
            linerNotes: t('recap.canvasLinerNotes'),
            avgRating: t('recap.canvasAvgRating'),
            heavyRotation: t('recap.canvasHeavyRotation'),
            onLiner: t('recap.canvasOnLiner', { handle: profile.handle }),
            shelvedShort: t('recap.canvasShelvedShort', { count: realShelvedCount }),
            notesBadge: t('recap.canvasNotesBadge', { count: periodReviews.length }),
            avgBadge: t('recap.canvasAvgBadge', { avg: realAvgRating.toFixed(1) }),
            logBadge: t('recap.canvasLogBadge'),
            noReleases: t('recap.canvasNoReleases'),
          },
        });

        if (!blob) {
          setExportStatus(t('recap.exportFailedBody'));
          return;
        }

        const file = new File([blob], 'liner-recap.png', { type: 'image/png' });
        const nav = typeof navigator !== 'undefined' ? navigator : undefined;
        if (
          nav &&
          typeof nav.share === 'function' &&
          typeof nav.canShare === 'function' &&
          nav.canShare({ files: [file] })
        ) {
          await nav.share({
            files: [file],
            title: t('recap.shareDialogTitle'),
          });
          setExportStatus(t('recap.webExportSuccess'));
          return;
        }

        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'liner-recap.png';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setExportStatus(t('recap.webExportSuccess'));
        return;
      }

      const uri = await captureRef(shotRef as Parameters<typeof captureRef>[0], {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      if (!uri) {
        Alert.alert(t('recap.exportFailedTitle'), t('recap.exportFailedBody'));
        return;
      }
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: t('recap.shareDialogTitle'),
        });
      } else {
        setExportStatus(t('recap.shareUnavailable'));
      }
    } catch {
      if (Platform.OS === 'web') {
        setExportStatus(t('recap.shareErrorBody'));
      } else {
        Alert.alert(t('recap.shareErrorTitle'), t('recap.shareErrorBody'));
      }
    } finally {
      setExporting(false);
    }
  };

  const hasMiniDeck = Boolean(audio.activeTrack || audio.notice);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <LinerHeader
        sectionTitle={t('recap.title')}
        rightAccessory={
          <View
            style={[
              styles.ratioSwitch,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            {(
              [
                { id: 'story', label: '9:16' },
                { id: 'square', label: '1:1' },
              ] as { id: RecapRatio; label: string }[]
            ).map((r) => {
              const active = recapConfig.ratio === r.id;
              return (
                <Pressable
                  key={r.id}
                  onPress={() => updateRecapConfig({ ratio: r.id })}
                  style={[
                    styles.ratioPill,
                    { backgroundColor: active ? theme.colors.accent : 'transparent' },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 10.5,
                      fontWeight: '800',
                      color: active ? theme.colors.accentText : theme.colors.muted,
                    }}
                  >
                    {r.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        }
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: hasMiniDeck ? 156 : 96 },
            isDesktop && {
              maxWidth: 900,
              width: '100%',
              alignSelf: 'center',
              paddingHorizontal: 24,
              paddingTop: 22,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Period Selector (Month/Year + All Time) */}
          <View style={{ gap: 6 }}>
            <Text style={[styles.sectionLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
              {t('recap.periodLabel')}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 7 }}
            >
              {periodOptions.map((opt) => {
                const active = activePeriodKey === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => updateRecapConfig({ periodKey: opt.key })}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.colors.accent : theme.colors.surface,
                        borderColor: active ? theme.colors.accent : theme.colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10.5,
                        fontWeight: '800',
                        color: active ? theme.colors.accentText : theme.colors.muted,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Quick Preset Strip */}
          <View
            style={[
              styles.presetStrip,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            {(
              [
                { id: 'jewel', label: t('recap.presetJewel') },
                { id: 'receipt', label: t('recap.presetReceipt') },
                { id: 'shelfie', label: t('recap.presetShelfie') },
              ] as { id: RecapPreset; label: string }[]
            ).map((p) => {
              const active = recapConfig.preset === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => updateRecapConfig({ preset: p.id })}
                  style={[
                    styles.presetBtn,
                    { backgroundColor: active ? theme.colors.accent : 'transparent' },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 11,
                      fontWeight: '800',
                      color: active ? theme.colors.accentText : theme.colors.muted,
                    }}
                  >
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Empty period notice OR Live Capturable Share Card */}
          {isPeriodEmpty ? (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  alignItems: 'center',
                  paddingVertical: 28,
                },
              ]}
            >
              <Text style={{ fontSize: 15, fontWeight: '800', color: theme.colors.text, textAlign: 'center' }}>
                {t('recap.emptyPeriodTitle', { period: activePeriodLabel })}
              </Text>
              <Text style={{ fontSize: 13, color: theme.colors.muted, textAlign: 'center' }}>
                {t('recap.emptyPeriodBody')}
              </Text>
            </View>
          ) : (
            <View style={styles.stageWrap}>
              <View ref={shotRef} collapsable={false}>
                <RecapCardCanvas
                  config={recapConfig}
                  handle={profile.handle}
                  defaultTitle={activePeriodLabel}
                  topItems={topItems}
                  spotlightReview={activeSpotlight}
                  totalLogged={realShelvedCount}
                  totalReviews={periodReviews.length}
                  avgRating={realAvgRating}
                />
              </View>
            </View>
          )}

          {/* Quick Settings + Expandable Advanced Drawer */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}
          >
            <Text style={[styles.sectionLabel, { fontFamily: theme.fonts.mono, color: theme.colors.muted }]}>
              {t('recap.quickSettings')}
            </Text>

            <View style={styles.rowGap}>
              {(
                [
                  { id: 'acrylic', label: t('common.acrylic'), icon: 'sun' },
                  { id: 'midnight', label: t('common.midnight'), icon: 'moon' },
                  { id: 'chrome', label: t('common.chrome'), icon: 'sparkle' },
                ] as { id: RecapFinish; label: string; icon: 'sun' | 'moon' | 'sparkle' }[]
              ).map((f) => {
                const active = recapConfig.finish === f.id;
                const fg = active ? theme.colors.accent : theme.colors.muted;
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => updateRecapConfig({ finish: f.id })}
                    style={[
                      styles.finishBtn,
                      {
                        backgroundColor: active ? theme.colors.accentSoft : theme.colors.surfaceAlt,
                        borderColor: active ? theme.colors.accent : theme.colors.border,
                      },
                    ]}
                  >
                    {f.icon === 'sun' && <IconSun size={13} color={fg} />}
                    {f.icon === 'moon' && <IconMoon size={13} color={fg} />}
                    {f.icon === 'sparkle' && <IconSparkle size={13} color={fg} />}
                    <Text
                      numberOfLines={1}
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10.5,
                        fontWeight: '700',
                        color: fg,
                        flexShrink: 1,
                      }}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Media Kind Filter (All / Albums / Songs) */}
            <View style={styles.rowGap}>
              {(
                [
                  { id: 'all', label: t('common.all') },
                  { id: 'album', label: t('common.albums') },
                  { id: 'song', label: t('common.songs') },
                ] as const
              ).map((mf) => {
                const active = activeMediaFilter === mf.id;
                return (
                  <Pressable
                    key={mf.id}
                    onPress={() =>
                      updateRecapConfig({ mediaFilter: mf.id, featuredItemId: undefined })
                    }
                    style={[
                      styles.finishBtn,
                      {
                        backgroundColor: active
                          ? theme.colors.accentSoft
                          : theme.colors.surfaceAlt,
                        borderColor: active ? theme.colors.accent : theme.colors.border,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10.5,
                        fontWeight: '800',
                        color: active ? theme.colors.accent : theme.colors.muted,
                      }}
                    >
                      {mf.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.wrapRow}>
              {[
                { key: 'showQuote' as const, label: t('recap.toggleQuote'), active: recapConfig.showQuote },
                { key: 'showStats' as const, label: t('recap.toggleStats'), active: recapConfig.showStats },
                { key: 'showStickers' as const, label: t('recap.toggleStamps'), active: recapConfig.showStickers },
              ].map((tog) => (
                <Pressable
                  key={tog.key}
                  onPress={() => updateRecapConfig({ [tog.key]: !tog.active })}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: tog.active ? theme.colors.accentSoft : theme.colors.surfaceAlt,
                      borderColor: tog.active ? theme.colors.accent : theme.colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 11,
                      fontWeight: '700',
                      color: tog.active ? theme.colors.accent : theme.colors.muted,
                    }}
                  >
                    {tog.active ? '✓' : '+'} {tog.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Featured Album / Track Picker for Preset 1 (Hero Vinyl/CD) */}
            {recapConfig.preset === 'jewel' && periodCandidateItems.length > 1 && (
              <View style={{ gap: 6, marginTop: 2 }}>
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 10,
                    fontWeight: '800',
                    color: theme.colors.muted,
                  }}
                >
                  {t('recap.featuredReleaseLabel')}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 7 }}
                >
                  {periodCandidateItems.map((entry) => {
                    const active = topItems[0]?.item.id === entry.item.id;
                    return (
                      <Pressable
                        key={entry.item.id}
                        onPress={() => updateRecapConfig({ featuredItemId: entry.item.id })}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active
                              ? theme.colors.accentSoft
                              : theme.colors.surfaceAlt,
                            borderColor: active ? theme.colors.accent : theme.colors.border,
                            maxWidth: 170,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10.5,
                            fontWeight: '800',
                            color: active ? theme.colors.accent : theme.colors.muted,
                          }}
                        >
                          {entry.item.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            <Pressable
              onPress={() => setAdvancedOpen((prev) => !prev)}
              style={[styles.advancedHeader, { borderTopColor: theme.colors.border }]}
            >
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11,
                  fontWeight: '800',
                  color: theme.colors.accent,
                }}
              >
                {t('recap.advancedEditor')}
              </Text>
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, color: theme.colors.muted }}>
                {advancedOpen ? t('common.hide') : t('common.customize')}
              </Text>
            </Pressable>

            {advancedOpen && (
              <View style={styles.advancedBody}>
                <View style={{ gap: 5 }}>
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, color: theme.colors.muted }}>
                    {t('recap.customTitleLabel')}
                  </Text>
                  <TextInput
                    value={recapConfig.customTitle}
                    onChangeText={(txt) => updateRecapConfig({ customTitle: txt })}
                    maxLength={24}
                    placeholder={activePeriodLabel}
                    placeholderTextColor={theme.colors.muted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.colors.surfaceAlt,
                        borderColor: theme.colors.border,
                        color: theme.colors.text,
                      },
                    ]}
                  />
                </View>

                <View style={styles.quoteSwapRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                    <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, color: theme.colors.muted }}>
                      {t('recap.spotlightQuoteLabel')}
                    </Text>
                    {activeSpotlight && activeSpotlight.privacy !== 'public' && (
                      <View
                        style={[
                          styles.privacyPill,
                          { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                        ]}
                      >
                        <IconLock size={10} color={theme.colors.muted} />
                        <Text style={{ fontFamily: theme.fonts.mono, fontSize: 9.5, color: theme.colors.muted }}>
                          {activeSpotlight.privacy === 'diary'
                            ? t('recap.quoteBadgeDiary')
                            : t('recap.quoteBadgeFriends')}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Pressable onPress={cycleSpotlightQuote} disabled={quotableReviews.length <= 1}>
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 11,
                        fontWeight: '800',
                        color: quotableReviews.length > 1 ? theme.colors.accent : theme.colors.muted,
                      }}
                    >
                      {t('recap.swapQuote')}
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.wrapRow}>
                  <Pressable
                    onPress={() =>
                      updateRecapConfig({ allowPrivateSpotlight: !allowPrivateSpotlight })
                    }
                    style={[
                      styles.chip,
                      {
                        backgroundColor: allowPrivateSpotlight
                          ? theme.colors.accentSoft
                          : theme.colors.surfaceAlt,
                        borderColor: allowPrivateSpotlight
                          ? theme.colors.accent
                          : theme.colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10.5,
                        fontWeight: '700',
                        color: allowPrivateSpotlight ? theme.colors.accent : theme.colors.muted,
                      }}
                    >
                      {allowPrivateSpotlight ? '✓' : '+'} {t('recap.allowPrivateQuotes')}
                    </Text>
                  </Pressable>

                  {activePeriodKey === 'all' && (
                    <Pressable
                      onPress={() =>
                        updateRecapConfig({
                          includePrivateCollections: !includePrivateCollections,
                        })
                      }
                      style={[
                        styles.chip,
                        {
                          backgroundColor: includePrivateCollections
                            ? theme.colors.accentSoft
                            : theme.colors.surfaceAlt,
                          borderColor: includePrivateCollections
                            ? theme.colors.accent
                            : theme.colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontFamily: theme.fonts.mono,
                          fontSize: 10.5,
                          fontWeight: '700',
                          color: includePrivateCollections
                            ? theme.colors.accent
                            : theme.colors.muted,
                        }}
                      >
                        {includePrivateCollections ? '✓' : '+'} {t('recap.includePrivateCollections')}
                      </Text>
                    </Pressable>
                  )}
                </View>

                <View style={styles.accentRow}>
                  <View style={styles.swatchGroup}>
                    {ADVANCED_ACCENT_SWATCHES.map((sw) => {
                      const selected = (recapConfig.customAccent || '#E83A1E') === sw.hex;
                      return (
                        <Pressable
                          key={sw.id}
                          onPress={() => updateRecapConfig({ customAccent: sw.hex })}
                          style={[
                            styles.swatch,
                            {
                              backgroundColor: sw.hex,
                              borderColor: selected ? theme.colors.text : 'transparent',
                            },
                          ]}
                        />
                      );
                    })}
                  </View>

                  <Pressable
                    onPress={() => updateRecapConfig({ showDotGrid: !recapConfig.showDotGrid })}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: recapConfig.showDotGrid
                          ? theme.colors.accentSoft
                          : theme.colors.surfaceAlt,
                        borderColor: recapConfig.showDotGrid
                          ? theme.colors.accent
                          : theme.colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10.5,
                        fontWeight: '700',
                        color: recapConfig.showDotGrid ? theme.colors.accent : theme.colors.muted,
                      }}
                    >
                      {recapConfig.showDotGrid ? '✓' : '+'} {t('recap.dotGrid')}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          {exportStatus && (
            <Text style={{ fontSize: 12, color: theme.colors.muted, textAlign: 'center' }}>
              {exportStatus}
            </Text>
          )}

          <Pressable
            onPress={() => void handleExportShare()}
            disabled={exporting || isPeriodEmpty}
            style={[
              styles.exportBtn,
              {
                backgroundColor: theme.colors.accent,
                opacity: exporting || isPeriodEmpty ? 0.55 : 1,
              },
            ]}
          >
            {exporting ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <ActivityIndicator size="small" color={theme.colors.accentText} />
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 13,
                    fontWeight: '900',
                    color: theme.colors.accentText,
                    letterSpacing: 1,
                  }}
                >
                  {t('recap.exporting')}
                </Text>
              </View>
            ) : (
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 13,
                  fontWeight: '900',
                  color: theme.colors.accentText,
                  letterSpacing: 1,
                }}
              >
                {recapConfig.ratio === 'story' ? t('recap.exportStory') : t('recap.exportSquare')}
              </Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  ratioSwitch: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 10,
    borderWidth: 1,
    gap: 2,
  },
  ratioPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
  },
  scrollContent: {
    padding: 14,
    gap: 14,
  },
  presetStrip: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  presetBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  stageWrap: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  rowGap: {
    flexDirection: 'row',
    gap: 8,
  },
  finishBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  advancedHeader: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  advancedBody: {
    gap: 12,
    paddingTop: 2,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13.5,
  },
  quoteSwapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  accentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  swatchGroup: {
    flexDirection: 'row',
    gap: 8,
  },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
  },
  exportBtn: {
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
});

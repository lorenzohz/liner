import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { LinerLogo } from '@/components/brand/LinerLogo';
import { IconClose, IconMoon, IconMusicNote, IconShare, IconSun } from '@/components/icons/LinerIcons';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { HalfStarDisplay } from '@/components/review/HalfStarRating';
import { useTranslation } from '@/i18n/useTranslation';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { CatalogItem, CoverSeed, Review } from '@/types/liner';

interface ShareReviewModalProps {
  visible: boolean;
  review: Review;
  item: CatalogItem;
  onClose: () => void;
}

const SEED_PALETTES: Record<CoverSeed, [string, string, string]> = {
  amber: ['#F59E0B', '#D97706', '#78350F'],
  horizon: ['#38BDF8', '#2563EB', '#1E3A8A'],
  chrome: ['#E5E7EB', '#9CA3AF', '#374151'],
  mint: ['#34D399', '#059669', '#064E3B'],
  velvet: ['#A78BFA', '#7C3AED', '#3B0764'],
  vermilion: ['#FF6A4A', '#E83A1E', '#7F1D1D'],
  cobalt: ['#60A5FA', '#2563EB', '#1E3A8A'],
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
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.length > 1) {
    const joined = lines.join(' ');
    if (joined.length < text.trim().length) {
      lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[.,;:\s]+$/, '')}…`;
    }
  }
  return lines;
}

function loadImageForCanvas(url?: string): Promise<HTMLImageElement | null> {
  if (!url || typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 4000);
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

async function renderWebReviewStoryBlob(params: {
  review: Review;
  item: CatalogItem;
  finish: 'acrylic' | 'midnight';
  ratedOnLabel: string;
  standoutLabel: string;
}): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const { review, item, finish, ratedOnLabel, standoutLabel } = params;

  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const isDark = finish === 'midnight';
  const bg = isDark ? '#0C0C0E' : '#F5F4F0';
  const surface = isDark ? '#151519' : '#FFFFFF';
  const border = isDark ? '#27272E' : '#E2DFD7';
  const text = isDark ? '#F5F4F0' : '#151412';
  const muted = isDark ? '#98968E' : '#66635B';
  const accent = isDark ? '#FF5436' : '#E83A1E';
  const starGold = '#FBBF24';

  // Background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle hardware dot grid
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(21,20,18,0.08)';
  for (let y = 76; y < H; y += 96) {
    for (let x = 72; x < W; x += 96) {
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const padX = 96;
  const topSafe = 252; // Clears Instagram Story progress bars + username header
  const bottomSafe = 300; // Clears Instagram Story reply bar + heart/share buttons

  // Top LINER Booklet Logo + Pill (inside Instagram safe zone)
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(padX + 30, topSafe + 30, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(padX + 30, topSafe + 30, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = text;
  ctx.font = '900 38px monospace';
  ctx.fillText('LINER', padX + 78, topSafe + 43);

  ctx.font = '800 22px monospace';
  const badgeW = ctx.measureText(ratedOnLabel).width + 40;
  drawRoundedRect(ctx, W - padX - badgeW, topSafe + 6, badgeW, 48, 24);
  ctx.fillStyle = isDark ? 'rgba(255,84,54,0.16)' : 'rgba(232,58,30,0.12)';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.fillText(ratedOnLabel, W - padX - badgeW / 2, topSafe + 38);
  ctx.textAlign = 'left';

  // Physical Media Sleeve + Peeking Disc (optically centered)
  const sleeveSize = 440;
  const discR = sleeveSize * 0.45;
  const discOffset = sleeveSize * 0.24;
  const totalVisualW = sleeveSize + discOffset;
  const sleeveX = Math.round((W - totalVisualW) / 2);
  const sleeveY = topSafe + 112;
  const discCx = sleeveX + sleeveSize - (discR - discOffset);
  const discCy = sleeveY + sleeveSize / 2;

  // Peeking Disc (Vinyl LP or CD)
  ctx.save();
  ctx.beginPath();
  ctx.arc(discCx, discCy, discR, 0, Math.PI * 2);
  if (review.format === 'vinyl') {
    ctx.fillStyle = '#141416';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 3;
    for (const rFrac of [0.88, 0.76, 0.64, 0.52]) {
      ctx.beginPath();
      ctx.arc(discCx, discCy, discR * rFrac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(discCx, discCy, discR * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  } else {
    const cdGrad = ctx.createLinearGradient(
      discCx - discR,
      discCy - discR,
      discCx + discR,
      discCy + discR
    );
    cdGrad.addColorStop(0, '#E2E8F0');
    cdGrad.addColorStop(0.5, '#F8FAFC');
    cdGrad.addColorStop(1, '#94A3B8');
    ctx.fillStyle = cdGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(discCx, discCy, discR * 0.12, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  // Cover Artwork
  const img = await loadImageForCanvas(item.coverUrl);
  ctx.save();
  drawRoundedRect(ctx, sleeveX, sleeveY, sleeveSize, sleeveSize, 26);
  ctx.clip();
  if (img) {
    ctx.drawImage(img, sleeveX, sleeveY, sleeveSize, sleeveSize);
  } else {
    const [c1, c2, c3] = SEED_PALETTES[item.coverSeed] || SEED_PALETTES.vermilion;
    const g = ctx.createLinearGradient(sleeveX, sleeveY, sleeveX + sleeveSize, sleeveY + sleeveSize);
    g.addColorStop(0, c1);
    g.addColorStop(0.55, c2);
    g.addColorStop(1, c3);
    ctx.fillStyle = g;
    ctx.fillRect(sleeveX, sleeveY, sleeveSize, sleeveSize);
  }
  ctx.restore();

  drawRoundedRect(ctx, sleeveX, sleeveY, sleeveSize, sleeveSize, 26);
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Title & Artist
  let cursorY = sleeveY + sleeveSize + 72;
  ctx.fillStyle = text;
  ctx.font = '900 48px sans-serif';
  ctx.textAlign = 'center';
  const titleLines = wrapCanvasText(ctx, item.title, W - padX * 2, 2);
  for (const tl of titleLines) {
    ctx.fillText(tl, W / 2, cursorY);
    cursorY += 56;
  }

  ctx.fillStyle = muted;
  ctx.font = '700 30px sans-serif';
  ctx.fillText(`${item.artist} · ${item.year}`, W / 2, cursorY + 2);
  cursorY += 62;

  // Rating Badge
  if (review.rating !== null) {
    const scoreStr = `${review.rating.toFixed(1)} ★`;
    ctx.font = '900 50px monospace';
    ctx.fillStyle = starGold;
    ctx.fillText(scoreStr, W / 2, cursorY + 8);
    cursorY += 72;
  }

  const footerY = H - bottomSafe;

  // Review Quote Card (bounded above Instagram's bottom reply bar)
  ctx.textAlign = 'left';
  if (review.body.trim().length > 0) {
    const reservedForStandout = review.bestTrack ? 104 : 24;
    const availH = Math.max(150, footerY - 64 - reservedForStandout - cursorY);
    const quoteBoxH = Math.min(290, availH);
    drawRoundedRect(ctx, padX, cursorY, W - padX * 2, quoteBoxH, 24);
    ctx.fillStyle = surface;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = text;
    ctx.font = '600 30px sans-serif';
    const maxLines = Math.max(2, Math.floor((quoteBoxH - 64) / 42));
    const qLines = wrapCanvasText(ctx, `“${review.body.trim()}”`, W - padX * 2 - 64, maxLines);
    qLines.forEach((ln, idx) => {
      ctx.fillText(ln, padX + 32, cursorY + 62 + idx * 42);
    });
    cursorY += quoteBoxH + 26;
  }

  // Standout Track Pill
  if (review.bestTrack && cursorY + 72 < footerY - 36) {
    drawRoundedRect(ctx, padX, cursorY, W - padX * 2, 72, 18);
    ctx.fillStyle = isDark ? 'rgba(255,84,54,0.14)' : 'rgba(232,58,30,0.09)';
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.font = '800 22px monospace';
    ctx.fillText(`${standoutLabel}: ${review.bestTrack}`.slice(0, 50), padX + 26, cursorY + 44);
  }

  // Footer Handle Stamp (well above Instagram Story reply bar)
  ctx.fillStyle = muted;
  ctx.font = '800 26px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`@${review.authorHandle.toUpperCase()}  ·  LINER.APP`, W / 2, footerY);
  ctx.textAlign = 'left';

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 1);
  });
}

export function ShareReviewModal({
  visible,
  review,
  item,
  onClose,
}: ShareReviewModalProps) {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const cardRef = useRef<React.ComponentRef<typeof View>>(null);

  const [finish, setFinish] = useState<'acrylic' | 'midnight'>(
    theme.isDark ? 'midnight' : 'acrylic'
  );
  const [exporting, setExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const isCardDark = finish === 'midnight';
  const cardBg = isCardDark ? '#0C0C0E' : '#F5F4F0';
  const cardSurface = isCardDark ? '#151519' : '#FFFFFF';
  const cardBorder = isCardDark ? '#27272E' : '#E2DFD7';
  const cardText = isCardDark ? '#F5F4F0' : '#151412';
  const cardMuted = isCardDark ? '#98968E' : '#66635B';
  const cardAccent = isCardDark ? '#FF5436' : '#E83A1E';

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setStatusMsg(null);
    try {
      if (Platform.OS === 'web') {
        const blob = await renderWebReviewStoryBlob({
          review,
          item,
          finish,
          ratedOnLabel: t('shareReview.ratedOn'),
          standoutLabel: t('shareReview.favoriteTrack'),
        });
        if (!blob) {
          setStatusMsg(t('shareReview.nativeError'));
          return;
        }
        const safeSlug = item.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
          .slice(0, 32);
        const filename = `liner-${safeSlug || 'review'}.png`;

        const nav = typeof navigator !== 'undefined' ? navigator : undefined;
        const file =
          typeof File !== 'undefined' ? new File([blob], filename, { type: 'image/png' }) : null;

        if (
          file &&
          nav &&
          typeof nav.share === 'function' &&
          typeof nav.canShare === 'function' &&
          nav.canShare({ files: [file] })
        ) {
          try {
            await nav.share({
              files: [file],
              title: `${item.title} — LINER`,
            });
            setStatusMsg(t('shareReview.webSaved'));
            return;
          } catch {
            // Fall through to direct download if share sheet cancelled/rejected
          }
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        setStatusMsg(t('shareReview.webSaved'));
        return;
      }

      if (!cardRef.current) return;
      const uri = await captureRef(cardRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: `${item.title} — LINER`,
        });
      }
      setStatusMsg(t('shareReview.webSaved'));
    } catch {
      setStatusMsg(t('shareReview.nativeError'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.bgElevated,
              borderColor: theme.colors.border,
            },
          ]}
        >
          {/* Sheet Header */}
          <View style={[styles.sheetHeader, { borderBottomColor: theme.colors.border }]}>
            <Text
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 12,
                fontWeight: '900',
                letterSpacing: 1.4,
                color: theme.colors.text,
              }}
            >
              {t('shareReview.modalTitle')}
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <IconClose size={18} color={theme.colors.muted} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.sheetBody}
            showsVerticalScrollIndicator={false}
          >
            {/* Finish Toggle (Acrylic Day / Midnight Night) */}
            <View style={styles.toggleRow}>
              <Pressable
                onPress={() => setFinish('acrylic')}
                style={[
                  styles.finishChip,
                  {
                    backgroundColor:
                      finish === 'acrylic' ? theme.colors.accentSoft : theme.colors.surface,
                    borderColor:
                      finish === 'acrylic' ? theme.colors.accent : theme.colors.border,
                  },
                ]}
              >
                <IconSun
                  size={14}
                  color={finish === 'acrylic' ? theme.colors.accent : theme.colors.muted}
                />
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11,
                    fontWeight: '800',
                    color: finish === 'acrylic' ? theme.colors.accent : theme.colors.muted,
                  }}
                >
                  ACRYLIC
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setFinish('midnight')}
                style={[
                  styles.finishChip,
                  {
                    backgroundColor:
                      finish === 'midnight' ? theme.colors.accentSoft : theme.colors.surface,
                    borderColor:
                      finish === 'midnight' ? theme.colors.accent : theme.colors.border,
                  },
                ]}
              >
                <IconMoon
                  size={14}
                  color={finish === 'midnight' ? theme.colors.accent : theme.colors.muted}
                />
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11,
                    fontWeight: '800',
                    color: finish === 'midnight' ? theme.colors.accent : theme.colors.muted,
                  }}
                >
                  MIDNIGHT
                </Text>
              </Pressable>
            </View>

            {/* Outer preview frame (rounded on screen only — captured cardRef is full-bleed 9:16 with zero outer border) */}
            <View
              style={[
                styles.storyPreviewFrame,
                { borderColor: theme.colors.border },
              ]}
            >
              <View
                ref={cardRef}
                collapsable={false}
                style={[
                  styles.storyCard,
                  { backgroundColor: cardBg },
                ]}
              >
              {/* Card Top Brand Bar */}
              <View style={styles.cardTopBar}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <LinerLogo size={22} holeColor={cardBg} />
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 13,
                      fontWeight: '900',
                      letterSpacing: 2.5,
                      color: cardText,
                    }}
                  >
                    LINER
                  </Text>
                </View>
                <View
                  style={[
                    styles.cardBadge,
                    {
                      borderColor: cardAccent,
                      backgroundColor: isCardDark
                        ? 'rgba(255,84,54,0.14)'
                        : 'rgba(232,58,30,0.10)',
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 8.5,
                      fontWeight: '900',
                      color: cardAccent,
                    }}
                  >
                    {t('shareReview.ratedOn')}
                  </Text>
                </View>
              </View>

              {/* Sleeve + Disc */}
              <View style={styles.cardCenter}>
                <PhysicalMedia
                  format={review.format}
                  coverSeed={item.coverSeed}
                  coverUrl={item.coverUrl}
                  size={122}
                />

                <Text
                  numberOfLines={2}
                  style={{
                    fontSize: 18,
                    fontWeight: '900',
                    color: cardText,
                    textAlign: 'center',
                    marginTop: 12,
                  }}
                >
                  {item.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 13,
                    fontWeight: '600',
                    color: cardMuted,
                    textAlign: 'center',
                    marginTop: 2,
                  }}
                >
                  {item.artist} · {item.year}
                </Text>

                {review.rating !== null && (
                  <View style={{ marginTop: 10 }}>
                    <HalfStarDisplay rating={review.rating} size={18} />
                  </View>
                )}
              </View>

              {/* Pull Quote */}
              {review.body.trim().length > 0 && (
                <View
                  style={[
                    styles.quoteBox,
                    { backgroundColor: cardSurface, borderColor: cardBorder },
                  ]}
                >
                  <Text
                    numberOfLines={5}
                    style={{
                      fontSize: 13,
                      lineHeight: 19,
                      color: cardText,
                      fontWeight: '500',
                    }}
                  >
                    &ldquo;{review.body.trim()}&rdquo;
                  </Text>
                </View>
              )}

              {/* Standout Track */}
              {review.bestTrack ? (
                <View
                  style={[
                    styles.standoutRow,
                    {
                      backgroundColor: isCardDark
                        ? 'rgba(255,84,54,0.14)'
                        : 'rgba(232,58,30,0.09)',
                    },
                  ]}
                >
                  <IconMusicNote size={12} color={cardAccent} />
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 10,
                      fontWeight: '800',
                      color: cardAccent,
                      flex: 1,
                    }}
                  >
                    {t('shareReview.favoriteTrack')}: {review.bestTrack}
                  </Text>
                </View>
              ) : null}

              {/* Footer */}
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10,
                  fontWeight: '800',
                  color: cardMuted,
                  textAlign: 'center',
                  letterSpacing: 1.2,
                  marginTop: 'auto',
                }}
              >
                @{review.authorHandle.toUpperCase()} · LINER.APP
              </Text>
            </View>
            </View>

            {statusMsg && (
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11.5,
                  fontWeight: '700',
                  color: theme.colors.accent,
                  textAlign: 'center',
                }}
              >
                {statusMsg}
              </Text>
            )}

            {/* Primary Export CTA */}
            <Pressable
              onPress={() => void handleExport()}
              disabled={exporting}
              style={[
                styles.exportBtn,
                { backgroundColor: theme.colors.accent, opacity: exporting ? 0.7 : 1 },
              ]}
            >
              {exporting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <IconShare size={15} color="#FFFFFF" />
              )}
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 12,
                  fontWeight: '900',
                  letterSpacing: 1,
                  color: '#FFFFFF',
                }}
              >
                {exporting ? t('shareReview.exporting') : t('shareReview.exportBtn')}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    maxHeight: '92%',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  sheetBody: {
    padding: 18,
    gap: 14,
    alignItems: 'center',
    paddingBottom: 28,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  finishChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  storyPreviewFrame: {
    width: 296,
    height: 526, // Exact 9:16 aspect ratio
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  storyCard: {
    width: '100%',
    height: '100%',
    // Instagram Story safe zones: ~13% top (progress/profile bar), ~15.5% bottom (reply bar), ~8.5% sides
    paddingTop: 68,
    paddingBottom: 80,
    paddingHorizontal: 24,
    gap: 11,
  },
  cardTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  cardCenter: {
    alignItems: 'center',
    paddingTop: 4,
  },
  quoteBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  standoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  exportBtn: {
    width: '100%',
    maxWidth: 320,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
  },
});

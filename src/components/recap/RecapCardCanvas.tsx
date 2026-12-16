import React, { useId } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { LinerLogo } from '@/components/brand/LinerLogo';
import { ProceduralCover } from '@/components/media/ProceduralCover';
import { useTranslation } from '@/i18n/useTranslation';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { CatalogItem, RecapConfig } from '@/types/liner';

interface RecapCardCanvasProps {
  config: RecapConfig;
  handle: string;
  defaultTitle?: string;
  topItems: { item: CatalogItem; rating: number | null; format: 'vinyl' | 'cd' }[];
  spotlightReview?: { text: string; albumTitle: string; rating: number | null };
  totalLogged: number;
  totalReviews: number;
  avgRating: number;
}

const BARCODE_BARS = [
  2, 6, 10, 16, 20, 23, 29, 34, 38, 44, 47, 53, 58, 62, 69, 73, 77, 84, 88, 94, 99, 105, 110, 115,
  121, 126, 132, 138, 144, 149, 155, 161, 168, 173,
];

export function getContrastTextForHex(hex: string): '#151412' | '#FFFFFF' {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.34 ? '#151412' : '#FFFFFF';
}

/**
 * Pure React Native + SVG Monthly Recap & Library Share Card.
 * Supports 3 presets ('jewel', 'receipt', 'shelfie') across 9:16 Story & 1:1 Square ratios.
 * Strictly enforces Vinyl LP for albums and CD Jewel Case for songs in Preset 1.
 * Zero AI images — designed for crisp on-device ViewShot / Canvas2D PNG export & sharing.
 */
export function RecapCardCanvas({
  config,
  handle,
  defaultTitle,
  topItems,
  spotlightReview,
  totalLogged,
  totalReviews,
  avgRating,
}: RecapCardCanvasProps) {
  const theme = useLinerTheme();
  const { t, formatMonthYear } = useTranslation();
  const { width: screenWidth } = useWindowDimensions();

  const uid = useId().replace(/:/g, '');
  const cdGrad = `rc-cd-${uid}`;
  const chromeBgGrad = `rc-chr-${uid}`;
  const glareGrad = `rc-glr-${uid}`;

  const isStory = config.ratio === 'story';
  const maxWidth = Math.max(240, screenWidth - 28);
  const cardWidth = Math.min(isStory ? 300 : 326, maxWidth);
  const cardMinHeight = isStory ? Math.round(cardWidth * (16 / 9)) : cardWidth;

  const accent =
    config.customAccent ||
    (config.finish === 'midnight' ? '#FF5436' : '#E83A1E');
  const accentFg = getContrastTextForHex(accent);

  const finishPalette =
    config.finish === 'acrylic'
      ? {
          bg: '#F5F4F0',
          surface: 'rgba(255,255,255,0.9)',
          border: '#D5D2C9',
          text: '#151412',
          muted: '#615E57',
        }
      : config.finish === 'chrome'
        ? {
            bg: '#E2E8F0',
            surface: 'rgba(255,255,255,0.78)',
            border: '#94A3B8',
            text: '#0F172A',
            muted: '#475569',
          }
        : {
            bg: '#0C0C0E',
            surface: '#16161A',
            border: '#31313B',
            text: '#F6F4EF',
            muted: '#99979E',
          };

  const fallbackPeriodTitle = defaultTitle || formatMonthYear(new Date());
  const title = (config.customTitle.trim() || fallbackPeriodTitle).toUpperCase();
  const heroEntry = topItems[0];
  const heroItem = heroEntry?.item;
  const heroIsVinyl = heroItem ? heroItem.kind === 'album' : true;
  const logLabel = t('recap.canvasLogBadge');

  // PRESET 2: RECORD STORE RECEIPT
  if (config.preset === 'receipt') {
    return (
      <View
        style={[
          styles.receiptCard,
          {
            width: cardWidth,
            minHeight: cardMinHeight,
          },
        ]}
      >
        <View style={styles.sectionGap}>
          <View style={styles.receiptHeader}>
            <View style={styles.brandInline}>
              <LinerLogo size={22} accentOverride={accent} holeColor="#FFFDF5" />
              <Text style={[styles.receiptBrand, { fontFamily: theme.fonts.mono }]}>LINER</Text>
            </View>
            <Text style={[styles.receiptSub, { fontFamily: theme.fonts.mono }]}>
              {title} · {t('recap.canvasSpinReceipt')}
            </Text>
            <Text style={[styles.receiptMeta, { fontFamily: theme.fonts.mono }]}>
              {t('recap.canvasMember', { handle: handle.toUpperCase() })}
            </Text>
          </View>

          <View style={styles.receiptList}>
            {topItems.length === 0 ? (
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11,
                  color: '#71717A',
                  textAlign: 'center',
                  paddingVertical: 14,
                }}
              >
                {t('recap.canvasNoReleases')}
              </Text>
            ) : (
              topItems.slice(0, 4).map((entry, idx) => (
                <View key={entry.item.id} style={styles.receiptRow}>
                  <Text
                    numberOfLines={1}
                    style={[styles.receiptItemText, { fontFamily: theme.fonts.mono }]}
                  >
                    0{idx + 1}. {entry.item.title.toUpperCase()} [
                    {entry.item.kind === 'album' ? 'LP' : 'CD'}]
                  </Text>
                  <Text
                    style={[
                      styles.receiptScore,
                      { fontFamily: theme.fonts.mono, color: accent },
                    ]}
                  >
                    {entry.rating !== null ? `${entry.rating.toFixed(1)}★` : logLabel}
                  </Text>
                </View>
              ))
            )}
          </View>

          {config.showQuote && spotlightReview ? (
            <View style={styles.receiptQuoteBox}>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10,
                  fontWeight: '800',
                  color: accent,
                  marginBottom: 3,
                }}
              >
                {t('recap.canvasNoteOfMonth')}
              </Text>
              <Text
                numberOfLines={4}
                style={[styles.receiptQuoteText, { fontFamily: theme.fonts.mono }]}
              >
                “{spotlightReview.text}”
              </Text>
            </View>
          ) : null}

          {config.showStats ? (
            <View style={styles.receiptStats}>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptStatLabel, { fontFamily: theme.fonts.mono }]}>
                  {t('recap.canvasShelvedItems')}
                </Text>
                <Text style={[styles.receiptStatVal, { fontFamily: theme.fonts.mono }]}>
                  {totalLogged}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptStatLabel, { fontFamily: theme.fonts.mono }]}>
                  {t('recap.canvasLinerNotes')}
                </Text>
                <Text style={[styles.receiptStatVal, { fontFamily: theme.fonts.mono }]}>
                  {totalReviews}
                </Text>
              </View>
              <View style={styles.receiptRow}>
                <Text style={[styles.receiptStatLabel, { fontFamily: theme.fonts.mono }]}>
                  {t('recap.canvasAvgRating')}
                </Text>
                <Text style={[styles.receiptStatVal, { fontFamily: theme.fonts.mono }]}>
                  {avgRating.toFixed(1)} ★
                </Text>
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.receiptFooter}>
          {config.showStickers ? (
            <View style={[styles.stickerPill, { backgroundColor: accent }]}>
              <Text style={[styles.stickerPillText, { fontFamily: theme.fonts.mono, color: accentFg }]}>
                {t('recap.canvasHeavyRotation')}
              </Text>
            </View>
          ) : null}
          <Svg width={176} height={24} viewBox="0 0 180 24" style={{ marginTop: 6 }}>
            {BARCODE_BARS.map((x, idx) => (
              <Rect
                key={x}
                x={x}
                y={0}
                width={idx % 3 === 0 ? 3 : 1.5}
                height={24}
                fill="#151412"
              />
            ))}
          </Svg>
          <Text style={[styles.receiptUrl, { fontFamily: theme.fonts.mono }]}>
            LINER.APP/@{handle.toUpperCase()}
          </Text>
        </View>
      </View>
    );
  }

  // PRESET 3: VINYL SHELFIE & PRESET 1: PHYSICAL HERO RECAP
  return (
    <View
      style={[
        styles.modernCard,
        {
          width: cardWidth,
          minHeight: cardMinHeight,
          backgroundColor: finishPalette.bg,
          borderColor: finishPalette.border,
          ...(isStory
            ? {
                borderRadius: 0,
                borderWidth: 0,
                paddingTop: 58,
                paddingBottom: 70,
                paddingHorizontal: 22,
              }
            : {}),
        },
      ]}
    >
      {/* Optional Chrome Iridescent SVG Backdrop */}
      {config.finish === 'chrome' && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 320 560"
            preserveAspectRatio="none"
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Defs>
              <LinearGradient id={chromeBgGrad} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#F1F5F9" />
                <Stop offset="28%" stopColor="#E0F2FE" />
                <Stop offset="56%" stopColor="#FCE7F3" />
                <Stop offset="82%" stopColor="#FEF3C7" />
                <Stop offset="100%" stopColor="#CBD5E1" />
              </LinearGradient>
            </Defs>
            <Rect width={320} height={560} fill={`url(#${chromeBgGrad})`} />
          </Svg>
        </View>
      )}

      {/* Optional Subtle Procedural Dot Grid */}
      {config.showDotGrid && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 320 560"
            preserveAspectRatio="xMidYMid slice"
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            {Array.from({ length: 12 }).map((_, row) =>
              Array.from({ length: 8 }).map((__, col) => (
                <Circle
                  key={`${row}-${col}`}
                  cx={20 + col * 40}
                  cy={20 + row * 44}
                  r={1.1}
                  fill={
                    config.finish === 'midnight'
                      ? 'rgba(255,255,255,0.1)'
                      : 'rgba(21,20,18,0.1)'
                  }
                />
              ))
            )}
          </Svg>
        </View>
      )}

      <View style={styles.sectionGap}>
        {/* Top Brand Row */}
        <View style={styles.modernHeader}>
          <View style={styles.brandInline}>
            <LinerLogo size={22} accentOverride={accent} holeColor={finishPalette.bg} />
            <Text
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 13,
                fontWeight: '900',
                letterSpacing: 2.5,
                color: finishPalette.text,
              }}
            >
              LINER
            </Text>
          </View>
          {!(config.periodKey === 'all' && !config.customTitle.trim()) && (
            <View style={[styles.dateChip, { backgroundColor: accent }]}>
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10,
                  fontWeight: '800',
                  color: accentFg,
                }}
              >
                {title}
              </Text>
            </View>
          )}
        </View>

        {config.preset === 'shelfie' ? (
          /* 2x2 Physical Sleeve Shelfie Grid */
          topItems.length === 0 ? (
            <View
              style={[
                styles.tracklistBox,
                {
                  backgroundColor: finishPalette.surface,
                  borderColor: finishPalette.border,
                  alignItems: 'center',
                  paddingVertical: 32,
                },
              ]}
            >
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11,
                  fontWeight: '700',
                  color: finishPalette.muted,
                }}
              >
                {t('recap.canvasNoReleases')}
              </Text>
            </View>
          ) : (
            <View style={styles.shelfGrid}>
              {topItems.slice(0, 4).map((entry) => (
                <View
                  key={entry.item.id}
                  style={[
                    styles.shelfTile,
                    {
                      backgroundColor: finishPalette.surface,
                      borderColor: finishPalette.border,
                    },
                  ]}
                >
                  <View style={styles.shelfCoverBox}>
                    <ProceduralCover
                      seed={entry.item.coverSeed}
                      coverUrl={entry.item.coverUrl}
                      size={112}
                      borderRadius={6}
                    />
                    <View style={styles.fmtPillOverlay}>
                      <Text style={[styles.fmtPillText, { fontFamily: theme.fonts.mono }]}>
                        {entry.item.kind === 'album' ? 'LP' : 'CD'}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.shelfTileMeta}>
                    <Text
                      numberOfLines={1}
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10,
                        fontWeight: '700',
                        color: finishPalette.text,
                        flex: 1,
                      }}
                    >
                      {entry.item.title}
                    </Text>
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 10,
                        fontWeight: '800',
                        color: accent,
                      }}
                    >
                      {entry.rating !== null ? `${entry.rating.toFixed(1)}★` : logLabel}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )
        ) : (
          /* PRESET 1: LOCKED Y2K HERO (Vinyl LP for albums, CD Jewel Case for songs) */
          <>
            <View style={styles.jewelHeroWrap}>
              <View style={styles.jewelHeroBox}>
                {heroIsVinyl ? (
                  /* Grooved Vinyl LP sliding out to the right */
                  <Svg
                    width={114}
                    height={114}
                    viewBox="0 0 114 114"
                    style={styles.heroDiscSvg}
                  >
                    <Circle cx={57} cy={57} r={55} fill="#0E0F13" stroke="#27272A" strokeWidth={2} />
                    <Circle cx={57} cy={57} r={45} fill="none" stroke="#232329" strokeWidth={1.2} />
                    <Circle cx={57} cy={57} r={36} fill="none" stroke="#27272F" strokeWidth={1.2} />
                    <Circle cx={57} cy={57} r={27} fill="none" stroke="#31313A" strokeWidth={1} />
                    <Path
                      d="M22 35 A42 42 0 0 1 50 16"
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth={3}
                      strokeLinecap="round"
                    />
                    <Circle cx={57} cy={57} r={19} fill={accent} />
                    <Circle cx={57} cy={57} r={4.5} fill="#09090B" />
                  </Svg>
                ) : (
                  /* Optical CD sliding out to the right */
                  <Svg
                    width={112}
                    height={112}
                    viewBox="0 0 112 112"
                    style={styles.heroDiscSvg}
                  >
                    <Defs>
                      <LinearGradient id={cdGrad} x1="8" y1="8" x2="104" y2="104" gradientUnits="userSpaceOnUse">
                        <Stop offset="0%" stopColor="#E2E8F0" />
                        <Stop offset="25%" stopColor="#A5F3FC" />
                        <Stop offset="50%" stopColor="#F5D0FE" />
                        <Stop offset="75%" stopColor="#FEF08A" />
                        <Stop offset="100%" stopColor="#CBD5E1" />
                      </LinearGradient>
                    </Defs>
                    <Circle cx={56} cy={56} r={54} fill={`url(#${cdGrad})`} stroke="#FFFFFF" strokeWidth={2} />
                    <Circle cx={56} cy={56} r={38} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth={1.2} />
                    <Circle cx={56} cy={56} r={17} fill="rgba(255,255,255,0.82)" stroke="#94A3B8" strokeWidth={1.5} />
                    <Circle cx={56} cy={56} r={7.5} fill={finishPalette.bg} stroke="#94A3B8" strokeWidth={1} />
                  </Svg>
                )}

                {heroIsVinyl ? (
                  /* Vinyl LP Cardstock Sleeve */
                  <View
                    style={[
                      styles.heroVinylSleeve,
                      {
                        borderColor:
                          config.finish === 'midnight'
                            ? 'rgba(255,255,255,0.22)'
                            : 'rgba(21,20,18,0.22)',
                      },
                    ]}
                  >
                    {heroItem ? (
                      <ProceduralCover
                        seed={heroItem.coverSeed}
                        coverUrl={heroItem.coverUrl}
                        size={120}
                        borderRadius={4}
                      />
                    ) : (
                      <View style={[styles.emptyHeroCover, { backgroundColor: finishPalette.surface }]}>
                        <Text
                          style={{
                            fontFamily: theme.fonts.mono,
                            fontSize: 10,
                            fontWeight: '700',
                            color: finishPalette.muted,
                          }}
                        >
                          {t('recap.canvasNoReleases')}
                        </Text>
                      </View>
                    )}
                    <View pointerEvents="none" style={styles.vinylEdgeCrease} />
                    <View style={styles.heroTagOverlay}>
                      <Text
                        numberOfLines={1}
                        style={{ fontFamily: theme.fonts.mono, fontSize: 9, color: '#fff', fontWeight: '700' }}
                      >
                        {heroItem ? `#1 ${heroItem.title}` : t('recap.canvasNoReleases')}
                      </Text>
                    </View>
                  </View>
                ) : (
                  /* CD Acrylic Jewel Case */
                  <View style={styles.heroJewelFront}>
                    <View style={styles.heroJewelSpine}>
                      <View style={styles.heroHingeDot} />
                      <View style={styles.heroHingeDot} />
                    </View>
                    <View style={{ flex: 1, position: 'relative' }}>
                      {heroItem ? (
                        <ProceduralCover
                          seed={heroItem.coverSeed}
                          coverUrl={heroItem.coverUrl}
                          size={116}
                          borderRadius={0}
                        />
                      ) : null}
                      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                        <Svg
                          width={116}
                          height={120}
                          viewBox="0 0 100 100"
                          style={StyleSheet.absoluteFill}
                          pointerEvents="none"
                        >
                          <Defs>
                            <LinearGradient id={glareGrad} x1="0" y1="0" x2="1" y2="1">
                              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.48" />
                              <Stop offset="36%" stopColor="#FFFFFF" stopOpacity="0.06" />
                              <Stop offset="40%" stopColor="#FFFFFF" stopOpacity="0" />
                              <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.16" />
                            </LinearGradient>
                          </Defs>
                          <Rect width={100} height={100} fill={`url(#${glareGrad})`} />
                        </Svg>
                      </View>
                      <View style={styles.heroTagOverlay}>
                        <Text
                          numberOfLines={1}
                          style={{ fontFamily: theme.fonts.mono, fontSize: 9, color: '#fff', fontWeight: '700' }}
                        >
                          {heroItem ? `#1 ${heroItem.title}` : t('recap.canvasNoReleases')}
                        </Text>
                      </View>
                    </View>
                  </View>
                )}
              </View>
            </View>

            {/* Compact Top 3 Tracklist */}
            <View
              style={[
                styles.tracklistBox,
                {
                  backgroundColor: finishPalette.surface,
                  borderColor: finishPalette.border,
                },
              ]}
            >
              {topItems.length === 0 ? (
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 10.5,
                    color: finishPalette.muted,
                    textAlign: 'center',
                  }}
                >
                  {t('recap.canvasNoReleases')}
                </Text>
              ) : (
                topItems.slice(0, 3).map((entry, idx) => (
                  <View key={entry.item.id} style={styles.receiptRow}>
                    <Text
                      numberOfLines={1}
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 11,
                        color: finishPalette.text,
                        flex: 1,
                        paddingRight: 8,
                      }}
                    >
                      0{idx + 1}. {entry.item.title}
                    </Text>
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 11,
                        fontWeight: '800',
                        color: accent,
                      }}
                    >
                      {entry.rating !== null ? `${entry.rating.toFixed(1)}★` : logLabel}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </>
        )}

        {/* Spotlight Review Quote */}
        {config.showQuote && spotlightReview ? (
          <View
            style={[
              styles.quoteCard,
              {
                backgroundColor: finishPalette.surface,
                borderColor: finishPalette.border,
              },
            ]}
          >
            <Text numberOfLines={4} style={[styles.quoteBody, { color: finishPalette.text }]}>
              “{spotlightReview.text}”
            </Text>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 10,
                fontWeight: '700',
                color: accent,
                marginTop: 4,
              }}
            >
              — {spotlightReview.albumTitle}
              {spotlightReview.rating !== null ? ` · ${spotlightReview.rating.toFixed(1)}★` : ''}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Bottom Stickers & Stats Footer */}
      <View style={styles.modernFooter}>
        {config.showStickers ? (
          <View style={styles.stickersRow}>
            <View style={[styles.stickerPill, { backgroundColor: accent }]}>
              <Text style={[styles.stickerPillText, { fontFamily: theme.fonts.mono, color: accentFg }]}>
                {t('recap.canvasNotesBadge', { count: totalReviews })}
              </Text>
            </View>
            <View style={[styles.stickerPill, { backgroundColor: '#FBBF24' }]}>
              <Text
                style={[
                  styles.stickerPillText,
                  { fontFamily: theme.fonts.mono, color: '#1F1200' },
                ]}
              >
                {t('recap.canvasAvgBadge', { avg: avgRating.toFixed(1) })}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.handleStatsRow}>
          <Text
            style={{
              fontFamily: theme.fonts.mono,
              fontSize: 10,
              fontWeight: '700',
              color: finishPalette.muted,
            }}
          >
            {t('recap.canvasOnLiner', { handle })}
          </Text>
          {config.showStats ? (
            <Text
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 10,
                fontWeight: '700',
                color: finishPalette.muted,
              }}
            >
              {t('recap.canvasShelvedShort', { count: totalLogged })}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    gap: 12,
  },
  brandInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  receiptCard: {
    backgroundColor: '#FFFDF5',
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#151412',
    padding: 18,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 6,
  },
  receiptHeader: {
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderBottomColor: '#A1A1AA',
    gap: 3,
  },
  receiptBrand: {
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 3,
    color: '#151412',
  },
  receiptSub: {
    fontSize: 11,
    fontWeight: '700',
    color: '#151412',
    textAlign: 'center',
  },
  receiptMeta: {
    fontSize: 10,
    color: '#71717A',
  },
  receiptList: {
    gap: 7,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  receiptItemText: {
    fontSize: 11,
    color: '#151412',
    flex: 1,
    paddingRight: 8,
  },
  receiptScore: {
    fontSize: 11,
    fontWeight: '800',
  },
  receiptQuoteBox: {
    backgroundColor: '#F4F4F5',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#A1A1AA',
    borderRadius: 8,
    padding: 10,
  },
  receiptQuoteText: {
    fontSize: 10.5,
    lineHeight: 15,
    color: '#27272A',
  },
  receiptStats: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#A1A1AA',
    paddingTop: 10,
    gap: 4,
  },
  receiptStatLabel: {
    fontSize: 10.5,
    color: '#52525B',
  },
  receiptStatVal: {
    fontSize: 11,
    fontWeight: '800',
    color: '#151412',
  },
  receiptFooter: {
    alignItems: 'center',
    paddingTop: 14,
  },
  receiptUrl: {
    fontSize: 9.5,
    letterSpacing: 1.4,
    color: '#71717A',
    marginTop: 4,
  },
  modernCard: {
    borderRadius: 22,
    borderWidth: 1.5,
    padding: 18,
    justifyContent: 'space-between',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 8,
  },
  modernHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dateChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    maxWidth: 170,
  },
  jewelHeroWrap: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  jewelHeroBox: {
    width: 192,
    height: 120,
    position: 'relative',
    justifyContent: 'center',
  },
  heroDiscSvg: {
    position: 'absolute',
    right: 0,
    top: 3,
  },
  heroVinylSleeve: {
    width: 122,
    height: 120,
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1.2,
    backgroundColor: '#18181B',
    position: 'relative',
  },
  emptyHeroCover: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  vinylEdgeCrease: {
    position: 'absolute',
    left: 4,
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  heroJewelFront: {
    width: 124,
    height: 120,
    borderRadius: 7,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.75)',
    backgroundColor: '#18181B',
    flexDirection: 'row',
  },
  heroJewelSpine: {
    width: 10,
    backgroundColor: '#E2E8F0',
    borderRightWidth: 1,
    borderRightColor: 'rgba(100,116,139,0.5)',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  heroHingeDot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: '#64748B',
  },
  heroTagOverlay: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.75)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
  },
  tracklistBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
    gap: 6,
  },
  shelfGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  shelfTile: {
    flexBasis: '46%',
    flexGrow: 1,
    maxWidth: '49%',
    borderRadius: 11,
    borderWidth: 1,
    padding: 6,
    gap: 5,
  },
  shelfCoverBox: {
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 6,
  },
  fmtPillOverlay: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.8)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  fmtPillText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  shelfTileMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  quoteCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
  },
  quoteBody: {
    fontSize: 11.5,
    lineHeight: 16,
    fontStyle: 'italic',
  },
  modernFooter: {
    paddingTop: 12,
    gap: 8,
  },
  stickersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  stickerPill: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  stickerPillText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  handleStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});

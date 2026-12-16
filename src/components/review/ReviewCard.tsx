import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  IconClose,
  IconComment,
  IconEdit,
  IconFriends,
  IconLock,
  IconMore,
  IconMusicNote,
  IconShare,
  IconShield,
  IconTrash,
  IconWarning,
} from '@/components/icons/LinerIcons';
import { StylizedHeart } from '@/components/icons/StylizedHeart';
import { HoloAvatarDisc } from '@/components/media/HoloAvatarDisc';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { HalfStarDisplay } from '@/components/review/HalfStarRating';
import { ShareReviewModal } from '@/components/review/ShareReviewModal';
import { useTranslation } from '@/i18n/useTranslation';
import { submitContentReportRemote } from '@/services/linerRepository';
import { useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { CatalogItem, Review } from '@/types/liner';

interface ReviewCardProps {
  review: Review;
  item: CatalogItem;
  onPressItem?: () => void;
  onPressArtist?: () => void;
  onPressAuthor?: () => void;
  onPressComments?: () => void;
  onToggleLike: () => void;
  onEditReview?: () => void;
  onDeleteReview?: () => void;
  onBlockAuthor?: () => void;
}

export function ReviewCard({
  review,
  item,
  onPressItem,
  onPressArtist,
  onPressAuthor,
  onPressComments,
  onToggleLike,
  onEditReview,
  onDeleteReview,
  onBlockAuthor,
}: ReviewCardProps) {
  const theme = useLinerTheme();
  const { t, locale, formatRelativeTime } = useTranslation();
  const profile = useLinerStore((s) => s.profile);
  const authUserId = useLinerStore((s) => s.authUserId);

  const [cwRevealed, setCwRevealed] = useState(false);
  const [tracksExpanded, setTracksExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>('Abuse');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportNotice, setReportNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  const hasHiddenCw = Boolean(review.contentWarning) && !cwRevealed;
  const showMenuBtn = Boolean(
    review.isOwn ? onEditReview || onDeleteReview : true
  );

  const avatarUrl = review.isOwn ? profile.avatarUrl : review.authorAvatarUrl;
  const avatarBorderId = review.isOwn ? profile.avatarBorderId : review.authorAvatarBorderId;
  const avatarRingColor = review.isOwn
    ? profile.customAccent || theme.colors.accent
    : undefined;
  const relativeTime =
    (review.createdAtIso ? formatRelativeTime(review.createdAtIso) : '') || review.createdAtLabel;

  const confirmCrossPlatform = (
    title: string,
    message: string,
    confirmLabel: string,
    onConfirm: () => void
  ) => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        if (window.confirm(`${title}\n\n${message}`)) {
          onConfirm();
        }
        return;
      }
      onConfirm();
      return;
    }
    Alert.alert(title, message, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: confirmLabel, style: 'destructive', onPress: onConfirm },
    ]);
  };

  const confirmDelete = () => {
    setMenuOpen(false);
    if (!onDeleteReview) return;
    confirmCrossPlatform(
      t('review.deleteTitle'),
      t('review.deleteMessage', { title: item.title }),
      t('common.delete'),
      onDeleteReview
    );
  };

  const confirmBlock = () => {
    setMenuOpen(false);
    if (!onBlockAuthor) return;
    confirmCrossPlatform(
      t('review.blockTitle'),
      t('review.blockMessage', { handle: review.authorHandle }),
      t('common.block'),
      onBlockAuthor
    );
  };

  const reportReasons = [
    { key: 'harassment', label: t('report.reasonAbuse') },
    { key: 'spam', label: t('report.reasonSpam') },
    { key: 'hate', label: t('report.reasonHate') },
    { key: 'inappropriate', label: t('report.reasonInappropriate') },
  ];

  const handleSubmitReport = async () => {
    setReportBusy(true);
    setReportNotice(null);
    const res = await submitContentReportRemote(
      {
        targetType: 'review',
        targetId: review.id,
        reason: reportReason,
        details: reportDetails,
      },
      authUserId ?? undefined,
      locale
    );
    setReportBusy(false);
    if (!res.ok) {
      setReportNotice({ kind: 'err', text: res.error || t('report.failed') });
      return;
    }
    setReportDetails('');
    setReportOpen(false);
    setReportNotice({ kind: 'ok', text: t('report.submitted') });
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.lg,
        },
      ]}
    >
      {/* Author & Subtle Privacy / Actions Row */}
      <View style={styles.topRow}>
        <Pressable style={styles.authorRow} onPress={onPressAuthor} disabled={!onPressAuthor}>
          <HoloAvatarDisc
            initial={review.authorInitial}
            size={30}
            avatarUrl={avatarUrl}
            borderId={avatarBorderId}
            ringColor={avatarRingColor}
          />
          <View style={styles.authorMeta}>
            <Text style={[styles.handle, { color: theme.colors.text }]} numberOfLines={1}>
              @{review.authorHandle}
            </Text>
            <Text
              style={[
                styles.time,
                { fontFamily: theme.fonts.mono, color: theme.colors.muted },
              ]}
            >
              {relativeTime}
            </Text>
          </View>
        </Pressable>

        <View style={styles.topRight}>
          {/* Only show a quiet privacy icon when NOT public */}
          {review.privacy === 'friends' && (
            <View
              style={[
                styles.privacyIconBadge,
                { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
              ]}
            >
              <IconFriends size={12} color={theme.colors.muted} />
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10, color: theme.colors.muted }}>
                {t('common.friends')}
              </Text>
            </View>
          )}
          {review.privacy === 'diary' && (
            <View
              style={[
                styles.privacyIconBadge,
                { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
              ]}
            >
              <IconLock size={12} color={theme.colors.muted} />
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10, color: theme.colors.muted }}>
                {t('common.diary')}
              </Text>
            </View>
          )}

          {showMenuBtn && (
            <Pressable
              onPress={() => setMenuOpen((prev) => !prev)}
              hitSlop={10}
              style={styles.moreBtn}
              accessibilityLabel={t('review.optionsA11y')}
            >
              <IconMore size={18} color={theme.colors.muted} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Action Menu Drawer (Edit / Delete for Own Reviews, Report & Block for Others) */}
      {menuOpen && (
        <View
          style={[
            styles.actionBar,
            { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
          ]}
        >
          {review.isOwn ? (
            <>
              {onEditReview && (
                <Pressable
                  onPress={() => {
                    setMenuOpen(false);
                    onEditReview();
                  }}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                  ]}
                >
                  <IconEdit size={13} color={theme.colors.text} />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.colors.text }}>
                    {t('common.edit')}
                  </Text>
                </Pressable>
              )}
              {onDeleteReview && (
                <Pressable
                  onPress={confirmDelete}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: 'rgba(220,38,38,0.12)', borderColor: theme.colors.danger },
                  ]}
                >
                  <IconTrash size={13} color={theme.colors.danger} />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.colors.danger }}>
                    {t('common.delete')}
                  </Text>
                </Pressable>
              )}
            </>
          ) : (
            <>
              <Pressable
                onPress={() => {
                  setMenuOpen(false);
                  setReportNotice(null);
                  setReportOpen((prev) => !prev);
                }}
                style={[
                  styles.actionBtn,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <IconWarning size={13} color={theme.colors.warning} />
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.colors.text }}>
                  {t('common.report')}
                </Text>
              </Pressable>

              {onBlockAuthor && (
                <Pressable
                  onPress={confirmBlock}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: 'rgba(220,38,38,0.12)', borderColor: theme.colors.danger },
                  ]}
                >
                  <IconShield size={13} color={theme.colors.danger} />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.colors.danger }}>
                    {t('review.blockAuthor', { handle: review.authorHandle })}
                  </Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      )}

      {/* Inline Report Drawer */}
      {reportOpen && (
        <View
          style={[
            styles.reportBox,
            { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
          ]}
        >
          <View style={styles.reportHeader}>
            <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: theme.colors.text }}>
              {t('report.title')}
            </Text>
            <Pressable onPress={() => setReportOpen(false)} hitSlop={8}>
              <IconClose size={14} color={theme.colors.muted} />
            </Pressable>
          </View>

          <Text style={{ fontSize: 11.5, color: theme.colors.muted }}>
            {t('report.reasonPrompt')}
          </Text>
          <View style={styles.reasonWrap}>
            {reportReasons.map((r) => {
              const active = reportReason === r.label;
              return (
                <Pressable
                  key={r.key}
                  onPress={() => setReportReason(r.label)}
                  style={[
                    styles.reasonChip,
                    {
                      backgroundColor: active ? theme.colors.accent : theme.colors.surface,
                      borderColor: active ? theme.colors.accent : theme.colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: active ? theme.colors.accentText : theme.colors.text,
                    }}
                  >
                    {r.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={reportDetails}
            onChangeText={setReportDetails}
            placeholder={t('report.detailsPlaceholder')}
            placeholderTextColor={theme.colors.muted}
            maxLength={300}
            style={[
              styles.reportInput,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                color: theme.colors.text,
              },
            ]}
          />

          <Pressable
            onPress={() => void handleSubmitReport()}
            disabled={reportBusy}
            style={[styles.reportSubmitBtn, { backgroundColor: theme.colors.accent }]}
          >
            {reportBusy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: '#FFFFFF' }}>
                {t('report.submit')}
              </Text>
            )}
          </Pressable>
        </View>
      )}

      {reportNotice && (
        <Text
          style={{
            fontSize: 11.5,
            fontWeight: '700',
            color: reportNotice.kind === 'ok' ? theme.colors.accent : theme.colors.danger,
          }}
        >
          {reportNotice.text}
        </Text>
      )}

      {/* Physical Media (Tap Disc → 30s Audio Preview!) + Release Metadata */}
      <View style={styles.mediaRow}>
        <PhysicalMedia
          format={review.format}
          coverSeed={item.coverSeed}
          coverUrl={item.coverUrl}
          size={72}
          previewItem={item}
        />

        <View style={styles.infoCol}>
          <Pressable onPress={onPressItem} disabled={!onPressItem}>
            <Text style={[styles.title, { color: theme.colors.text }]} numberOfLines={1}>
              {item.title}
            </Text>
          </Pressable>

          <Pressable onPress={onPressArtist || onPressItem} hitSlop={4}>
            <Text style={[styles.artist, { color: theme.colors.muted }]} numberOfLines={1}>
              {item.artist} · {item.year}
            </Text>
          </Pressable>

          <View style={styles.ratingRow}>
            <HalfStarDisplay rating={review.rating} size={14} />
          </View>

          {review.stickerTag ? (
            <View style={[styles.stickerTag, { backgroundColor: theme.colors.foil }]}>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10,
                  fontWeight: '800',
                  color: theme.colors.foilText,
                }}
              >
                {review.stickerTag}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Review Copy or Content Warning Curtain */}
      {hasHiddenCw ? (
        <Pressable
          onPress={() => setCwRevealed(true)}
          style={[
            styles.cwCurtain,
            { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.warning },
          ]}
        >
          <View style={styles.cwTitleRow}>
            <IconWarning size={14} color={theme.colors.warning} />
            <Text
              style={{
                fontFamily: theme.fonts.mono,
                fontSize: 11,
                fontWeight: '800',
                color: theme.colors.warning,
                flex: 1,
              }}
            >
              {t('review.cwHeader', { warning: review.contentWarning ?? '' })}
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: theme.colors.muted, marginTop: 3 }}>
            {t('review.cwReveal')}
          </Text>
        </Pressable>
      ) : review.body ? (
        <Text style={[styles.body, { color: theme.colors.text }]}>{review.body}</Text>
      ) : null}

      {/* Individual Album Track Scores Breakdown */}
      {!hasHiddenCw &&
        review.trackRatings &&
        Object.keys(review.trackRatings).length > 0 && (
          <View style={{ gap: 6 }}>
            <Pressable
              onPress={() => setTracksExpanded((prev) => !prev)}
              style={[
                styles.trackScoresBar,
                { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
              ]}
            >
              <IconMusicNote size={12} color={theme.colors.accent} />
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10.5,
                  fontWeight: '800',
                  color: theme.colors.text,
                  flex: 1,
                }}
              >
                {tracksExpanded
                  ? t('review.hideTrackScores')
                  : t('review.trackScoresToggle', {
                      count: Object.keys(review.trackRatings).length,
                    })}
              </Text>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10.5,
                  fontWeight: '800',
                  color: theme.colors.accent,
                }}
              >
                {tracksExpanded ? '▴' : '▾'}
              </Text>
            </Pressable>

            {tracksExpanded && (
              <View
                style={[
                  styles.trackScoresList,
                  { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                ]}
              >
                {Object.entries(review.trackRatings).map(([trackName, score], idx) => (
                  <View
                    key={`${trackName}-${idx}`}
                    style={[
                      styles.trackScoreLine,
                      idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 12, color: theme.colors.text, flex: 1 }}
                    >
                      {trackName}
                    </Text>
                    <Text
                      style={{
                        fontFamily: theme.fonts.mono,
                        fontSize: 11,
                        fontWeight: '800',
                        color: theme.colors.accent,
                      }}
                    >
                      {Number(score).toFixed(1)} ★
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

      {/* Clean Footer: Optional Best Track + Stylized Heart Like & Comments */}
      <View style={[styles.footer, { borderTopColor: theme.colors.border }]}>
        <View style={styles.bestTrackWrap}>
          {review.bestTrack ? (
            <View style={styles.bestTrackRow}>
              <IconMusicNote size={12} color={theme.colors.muted} />
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 11,
                  color: theme.colors.muted,
                  flex: 1,
                }}
              >
                {review.bestTrack}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.actionsRow}>
          {onPressComments && review.commentPolicy !== 'off' && (
            <Pressable
              onPress={onPressComments}
              hitSlop={6}
              style={[
                styles.commentPill,
                { borderColor: theme.colors.border },
              ]}
              accessibilityLabel={t('review.commentsA11y', { count: review.commentsCount })}
            >
              <IconComment size={14} color={theme.colors.muted} />
              {review.commentsCount > 0 && (
                <Text
                  style={{
                    fontFamily: theme.fonts.mono,
                    fontSize: 11.5,
                    fontWeight: '700',
                    color: theme.colors.muted,
                  }}
                >
                  {review.commentsCount}
                </Text>
              )}
            </Pressable>
          )}

          <Pressable
            onPress={() => setShareOpen(true)}
            hitSlop={6}
            style={[styles.commentPill, { borderColor: theme.colors.border }]}
            accessibilityRole="button"
            accessibilityLabel={t('shareReview.btnA11y')}
          >
            <IconShare size={14} color={theme.colors.muted} />
          </Pressable>

          <StylizedHeart
            liked={review.likedByMe}
            count={review.likesCount}
            onPress={onToggleLike}
          />
        </View>
      </View>

      {shareOpen && (
        <ShareReviewModal
          visible={shareOpen}
          review={review}
          item={item}
          onClose={() => setShareOpen(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 15,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  authorMeta: {
    flex: 1,
    minWidth: 0,
  },
  handle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  time: {
    fontSize: 10.5,
    marginTop: 1,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  privacyIconBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  moreBtn: {
    padding: 4,
  },
  actionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  reportBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 11,
    gap: 8,
  },
  reportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reasonWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  reasonChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  reportInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12.5,
  },
  reportSubmitBtn: {
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  mediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  artist: {
    fontSize: 13,
  },
  ratingRow: {
    marginTop: 3,
  },
  stickerTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 5,
    marginTop: 4,
  },
  cwCurtain: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  cwTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
  },
  trackScoresBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  trackScoresList: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  trackScoreLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 6,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bestTrackWrap: {
    flex: 1,
    minWidth: 0,
  },
  bestTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  commentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
});

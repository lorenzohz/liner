import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { IconClose, IconTrash, IconWarning } from '@/components/icons/LinerIcons';
import { HoloAvatarDisc } from '@/components/media/HoloAvatarDisc';
import { useTranslation } from '@/i18n/useTranslation';
import {
  fetchReviewCommentsRemote,
  submitContentReportRemote,
} from '@/services/linerRepository';
import { useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { Review } from '@/types/liner';

interface CommentsModalProps {
  review: Review | null;
  onClose: () => void;
}

export function CommentsModal({ review, onClose }: CommentsModalProps) {
  const theme = useLinerTheme();
  const insets = useSafeAreaInsets();
  const { t, locale, formatRelativeTime } = useTranslation();

  const [draft, setDraft] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reportingCommentId, setReportingCommentId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<string>('Abuse');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  const authMode = useLinerStore((s) => s.authMode);
  const authUserId = useLinerStore((s) => s.authUserId);
  const profile = useLinerStore((s) => s.profile);
  const settings = useLinerStore((s) => s.settings);
  const mutualFriendIds = useLinerStore((s) => s.mutualFriendIds);
  const commentsByReviewId = useLinerStore((s) => s.commentsByReviewId);
  const addComment = useLinerStore((s) => s.addComment);
  const deleteComment = useLinerStore((s) => s.deleteComment);
  const setReviewComments = useLinerStore((s) => s.setReviewComments);

  const [prevReviewId, setPrevReviewId] = useState<string | undefined>(review?.id);
  if (prevReviewId !== review?.id) {
    setPrevReviewId(review?.id);
    setReportingCommentId(null);
    setReportFeedback(null);
    setErrorMsg(null);
    setDraft('');
  }

  useEffect(() => {
    if (!review || authMode !== 'authenticated') return;
    let cancelled = false;
    void fetchReviewCommentsRemote(review.id).then((rows) => {
      if (!cancelled) {
        setReviewComments(review.id, rows);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [review, authMode, setReviewComments]);

  if (!review) return null;

  const rawComments = commentsByReviewId[review.id] ?? [];
  const blockedSet = new Set(settings.blockedUserIds);
  const mutedLower = settings.mutedKeywords.map((k) => k.trim().toLowerCase()).filter(Boolean);
  const comments = rawComments.filter((c) => {
    if (blockedSet.has(c.authorId)) return false;
    if (mutedLower.length > 0) {
      const hay = `${c.body} ${c.authorHandle}`.toLowerCase();
      if (mutedLower.some((kw) => hay.includes(kw))) return false;
    }
    return true;
  });

  const currentUserId = authUserId || profile.id;
  const isFriend = review.isOwn || mutualFriendIds.includes(review.authorId);
  const canReply =
    review.commentPolicy === 'everyone' ||
    (review.commentPolicy === 'friends' && isFriend);

  const policyLabel =
    review.commentPolicy === 'friends'
      ? t('common.friends')
      : review.commentPolicy === 'everyone'
        ? t('common.everyone')
        : t('common.off');

  const handleSend = async () => {
    setErrorMsg(null);
    const res = await addComment(review.id, draft);
    if (!res.ok) {
      setErrorMsg(res.error || t('comments.errFailed'));
      return;
    }
    setDraft('');
  };

  const openUserProfile = (handle: string) => {
    onClose();
    router.push({ pathname: '/user/[handle]', params: { handle } });
  };

  const reportReasons = [
    { key: 'harassment', label: t('report.reasonAbuse') },
    { key: 'spam', label: t('report.reasonSpam') },
    { key: 'hate', label: t('report.reasonHate') },
    { key: 'inappropriate', label: t('report.reasonInappropriate') },
  ];

  const handleReportSubmit = async () => {
    if (!reportingCommentId) return;
    setReportBusy(true);
    setReportFeedback(null);
    const res = await submitContentReportRemote(
      {
        targetType: 'comment',
        targetId: reportingCommentId,
        reason: reportReason,
        details: reportDetails,
      },
      authUserId ?? undefined,
      locale
    );
    setReportBusy(false);
    if (!res.ok) {
      setReportFeedback({ kind: 'err', text: res.error || t('report.failed') });
      return;
    }
    setReportDetails('');
    setReportingCommentId(null);
    setReportFeedback({ kind: 'ok', text: t('report.submitted') });
  };

  return (
    <Modal visible={Boolean(review)} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.dismissArea} onPress={onClose} />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View style={[styles.sheetHeader, { borderBottomColor: theme.colors.border }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={{
                  fontFamily: theme.fonts.mono,
                  fontSize: 10.5,
                  fontWeight: '800',
                  color: theme.colors.accent,
                }}
              >
                {t('comments.headerPolicy', { policy: policyLabel.toUpperCase() })}
              </Text>
              <Text
                numberOfLines={1}
                style={{ fontSize: 15, fontWeight: '800', color: theme.colors.text }}
              >
                {t('comments.headerAuthor', { handle: review.authorHandle })}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn}>
              <IconClose size={18} color={theme.colors.muted} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {comments.length === 0 ? (
              <Text
                style={{
                  fontSize: 13,
                  color: theme.colors.muted,
                  textAlign: 'center',
                  paddingVertical: 22,
                }}
              >
                {t('comments.empty')}
              </Text>
            ) : (
              comments.map((c) => {
                const isOwnComment = c.authorId === currentUserId;
                const canDelete = isOwnComment || Boolean(review.isOwn);
                const avatarUrl = isOwnComment ? profile.avatarUrl : c.authorAvatarUrl;
                const avatarBorderId = isOwnComment
                  ? profile.avatarBorderId
                  : c.authorAvatarBorderId;
                const timeLabel =
                  (c.createdAtIso ? formatRelativeTime(c.createdAtIso) : '') || c.createdAtLabel;

                return (
                  <View
                    key={c.id}
                    style={[
                      styles.commentItem,
                      { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                    ]}
                  >
                    <Pressable onPress={() => openUserProfile(c.authorHandle)} hitSlop={4}>
                      <HoloAvatarDisc
                        initial={c.authorInitial}
                        size={28}
                        avatarUrl={avatarUrl}
                        borderId={avatarBorderId}
                        ringColor={isOwnComment ? profile.customAccent || theme.colors.accent : undefined}
                      />
                    </Pressable>
                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <View style={styles.commentMeta}>
                        <Pressable
                          onPress={() => openUserProfile(c.authorHandle)}
                          style={{ flexShrink: 1 }}
                        >
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 12.5, fontWeight: '800', color: theme.colors.text }}
                          >
                            @{c.authorHandle}
                          </Text>
                        </Pressable>
                        <View style={styles.metaRight}>
                          <Text
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 10,
                              color: theme.colors.muted,
                            }}
                          >
                            {timeLabel}
                          </Text>
                          {!isOwnComment && (
                            <Pressable
                              onPress={() => {
                                setReportFeedback(null);
                                setReportingCommentId((prev) => (prev === c.id ? null : c.id));
                              }}
                              hitSlop={8}
                              accessibilityLabel={t('common.report')}
                            >
                              <IconWarning size={13} color={theme.colors.muted} />
                            </Pressable>
                          )}
                          {canDelete && (
                            <Pressable
                              onPress={() => void deleteComment(review.id, c.id)}
                              hitSlop={8}
                              accessibilityLabel={t('comments.deleteA11y')}
                            >
                              <IconTrash size={13} color={theme.colors.muted} />
                            </Pressable>
                          )}
                        </View>
                      </View>
                      <Text style={{ fontSize: 13.5, color: theme.colors.text, lineHeight: 19 }}>
                        {c.body}
                      </Text>

                      {reportingCommentId === c.id && (
                        <View
                          style={[
                            styles.reportBox,
                            {
                              backgroundColor: theme.colors.surface,
                              borderColor: theme.colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontFamily: theme.fonts.mono,
                              fontSize: 10.5,
                              fontWeight: '800',
                              color: theme.colors.text,
                            }}
                          >
                            {t('report.title')}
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
                                      backgroundColor: active
                                        ? theme.colors.accent
                                        : theme.colors.surfaceAlt,
                                      borderColor: active
                                        ? theme.colors.accent
                                        : theme.colors.border,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      fontSize: 10.5,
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
                                backgroundColor: theme.colors.surfaceAlt,
                                borderColor: theme.colors.border,
                                color: theme.colors.text,
                              },
                            ]}
                          />
                          <View style={styles.reportActions}>
                            <Pressable
                              onPress={() => setReportingCommentId(null)}
                              style={[
                                styles.reportCancelBtn,
                                { borderColor: theme.colors.border },
                              ]}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.colors.muted }}>
                                {t('common.cancel')}
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => void handleReportSubmit()}
                              disabled={reportBusy}
                              style={[
                                styles.reportSubmitBtn,
                                { backgroundColor: theme.colors.accent },
                              ]}
                            >
                              {reportBusy ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                              ) : (
                                <Text
                                  style={{
                                    fontFamily: theme.fonts.mono,
                                    fontSize: 10.5,
                                    fontWeight: '800',
                                    color: '#FFFFFF',
                                  }}
                                >
                                  {t('report.submit')}
                                </Text>
                              )}
                            </Pressable>
                          </View>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          {reportFeedback && (
            <Text
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: reportFeedback.kind === 'ok' ? theme.colors.accent : theme.colors.danger,
                paddingHorizontal: 16,
                paddingBottom: 6,
              }}
            >
              {reportFeedback.text}
            </Text>
          )}

          {errorMsg && (
            <Text
              style={{
                fontSize: 12,
                color: theme.colors.danger,
                paddingHorizontal: 16,
                paddingBottom: 6,
              }}
            >
              {errorMsg}
            </Text>
          )}

          <View
            style={[
              styles.composerBar,
              {
                borderTopColor: theme.colors.border,
                paddingBottom: Math.max(insets.bottom, 12),
              },
            ]}
          >
            {canReply ? (
              <>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  placeholder={t('comments.placeholder')}
                  placeholderTextColor={theme.colors.muted}
                  maxLength={500}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.colors.surfaceAlt,
                      borderColor: theme.colors.border,
                      color: theme.colors.text,
                    },
                  ]}
                />
                <Pressable
                  onPress={handleSend}
                  style={[styles.sendBtn, { backgroundColor: theme.colors.accent }]}
                >
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 11.5,
                      fontWeight: '800',
                      color: '#fff',
                    }}
                  >
                    {t('comments.send')}
                  </Text>
                </Pressable>
              </>
            ) : (
              <Text style={{ fontSize: 12.5, color: theme.colors.muted }}>
                {review.commentPolicy === 'off'
                  ? t('comments.disabledOff')
                  : t('comments.disabledFriends')}
              </Text>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.52)',
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    maxHeight: '78%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  sheetHeader: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  closeBtn: {
    padding: 4,
  },
  list: {
    padding: 14,
    gap: 10,
  },
  commentItem: {
    flexDirection: 'row',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  commentMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 0,
  },
  reportBox: {
    marginTop: 6,
    padding: 9,
    borderRadius: 10,
    borderWidth: 1,
    gap: 7,
  },
  reasonWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  reasonChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  reportInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    fontSize: 12,
  },
  reportActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  reportCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  reportSubmitBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerBar: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  sendBtn: {
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 10,
  },
});

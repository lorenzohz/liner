import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import {
  IconCheck,
  IconChevronLeft,
  IconClose,
  IconEdit,
  IconGlobe,
  IconLock,
  IconPlus,
  IconSearch,
  IconTrash,
} from '@/components/icons/LinerIcons';
import { PhysicalMedia } from '@/components/media/PhysicalMedia';
import { ProceduralCover } from '@/components/media/ProceduralCover';
import { useTranslation } from '@/i18n/useTranslation';
import { useAudioPreview } from '@/services/audio/AudioPreviewProvider';
import { searchOpenMusicCatalog } from '@/services/music/openCatalogSearch';
import { resolveCatalogItem, useLinerStore } from '@/store/useLinerStore';
import { useLinerTheme } from '@/theme/ThemeProvider';
import type { CatalogItem } from '@/types/liner';

/**
 * Full Collection Detail & Editor:
 * View all releases, edit title/description/privacy, reorder items (persisted via collection_items.position),
 * add items inline, remove individual items, or delete list with cross-platform confirmation.
 */
export default function CollectionDetailScreen() {
  const theme = useLinerTheme();
  const { t } = useTranslation();
  const audio = useAudioPreview();
  const { id } = useLocalSearchParams<{ id: string }>();

  const collections = useLinerStore((s) => s.collections);
  const catalog = useLinerStore((s) => s.catalog);
  const itemIdAliases = useLinerStore((s) => s.itemIdAliases);
  const upsertCatalogItems = useLinerStore((s) => s.upsertCatalogItems);
  const resolveDefaultFormat = useLinerStore((s) => s.resolveDefaultFormat);
  const updateCollection = useLinerStore((s) => s.updateCollection);
  const deleteCollection = useLinerStore((s) => s.deleteCollection);
  const addItemToCollection = useLinerStore((s) => s.addItemToCollection);
  const removeItemFromCollection = useLinerStore((s) => s.removeItemFromCollection);
  const reorderCollectionItems = useLinerStore((s) => s.reorderCollectionItems);

  const collection = useMemo(
    () => collections.find((c) => c.id === id),
    [collections, id]
  );

  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [isPublicDraft, setIsPublicDraft] = useState(true);

  const [showAddPicker, setShowAddPicker] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [addSearching, setAddSearching] = useState(false);
  const [addMatches, setAddMatches] = useState<CatalogItem[]>([]);

  useEffect(() => {
    if (!showAddPicker) return;
    const trimmed = addQuery.trim();
    if (!trimmed) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setAddSearching(true);
      void searchOpenMusicCatalog(trimmed)
        .then((res) => {
          if (!cancelled) {
            if (res.length > 0) upsertCatalogItems(res);
            setAddMatches(res);
          }
        })
        .catch(() => {
          if (!cancelled) setAddMatches([]);
        })
        .finally(() => {
          if (!cancelled) setAddSearching(false);
        });
    }, 320);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [addQuery, showAddPicker, upsertCatalogItems]);

  const pickerCandidates = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    if (!q) return catalog.slice(0, 12);
    const local = catalog.filter(
      (c) => c.title.toLowerCase().includes(q) || c.artist.toLowerCase().includes(q)
    );
    const seen = new Set(addMatches.map((m) => m.id));
    return [...addMatches, ...local.filter((l) => !seen.has(l.id))].slice(0, 14);
  }, [addQuery, addMatches, catalog]);

  if (!collection) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]}>
        <View style={styles.missing}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: theme.colors.text }}>
            {t('collection.notFound')}
          </Text>
          <Pressable onPress={() => router.back()} style={{ marginTop: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: theme.colors.accent }}>
              {t('common.goBack')}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const items = collection.itemIds
    .map((itemId) => resolveCatalogItem(catalog, itemIdAliases, itemId))
    .filter((x): x is CatalogItem => Boolean(x));

  const startEditing = () => {
    setTitleDraft(collection.title);
    setDescDraft(collection.description);
    setIsPublicDraft(collection.isPublic);
    setEditing(true);
  };

  const saveEdit = () => {
    void updateCollection(collection.id, {
      title: titleDraft,
      description: descDraft,
      isPublic: isPublicDraft,
    });
    setEditing(false);
  };

  const confirmDelete = () => {
    const run = () => {
      void deleteCollection(collection.id);
      router.back();
    };
    if (Platform.OS === 'web') {
      if (
        typeof window !== 'undefined' &&
        window.confirm(t('collection.deleteMessage', { title: collection.title }))
      ) {
        run();
      }
      return;
    }
    Alert.alert(
      t('collection.deleteTitle'),
      t('collection.deleteMessage', { title: collection.title }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.delete'), style: 'destructive', onPress: run },
      ]
    );
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= collection.itemIds.length) return;
    const nextOrder = [...collection.itemIds];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(target, 0, moved);
    void reorderCollectionItems(collection.id, nextOrder);
  };

  const hasMiniDeck = Boolean(audio.activeTrack || audio.notice);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <View
        style={[
          styles.header,
          { backgroundColor: theme.colors.bgElevated, borderBottomColor: theme.colors.border },
        ]}
      >
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.backRow}>
          <IconChevronLeft size={20} color={theme.colors.accent} />
          <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.colors.accent }}>
            {t('common.back')}
          </Text>
        </Pressable>

        <View style={styles.headerRight}>
          <Pressable onPress={editing ? () => setEditing(false) : startEditing} hitSlop={8}>
            <IconEdit size={18} color={theme.colors.text} />
          </Pressable>
          <Pressable onPress={confirmDelete} hitSlop={8}>
            <IconTrash size={18} color={theme.colors.danger} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: hasMiniDeck ? 156 : 96 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.card,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          {editing ? (
            <View style={{ gap: 10 }}>
              <TextInput
                value={titleDraft}
                onChangeText={setTitleDraft}
                placeholder={t('collection.titlePlaceholder')}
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
              <TextInput
                value={descDraft}
                onChangeText={setDescDraft}
                placeholder={t('collection.descPlaceholder')}
                placeholderTextColor={theme.colors.muted}
                multiline
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.colors.surfaceAlt,
                    borderColor: theme.colors.border,
                    color: theme.colors.text,
                    minHeight: 64,
                  },
                ]}
              />
              <Pressable
                onPress={() => setIsPublicDraft((prev) => !prev)}
                style={[
                  styles.visToggle,
                  { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
                ]}
              >
                {isPublicDraft ? (
                  <IconGlobe size={15} color={theme.colors.accent} />
                ) : (
                  <IconLock size={15} color={theme.colors.muted} />
                )}
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.text, flex: 1 }}>
                  {isPublicDraft ? t('collection.publicLabel') : t('collection.privateLabel')}
                </Text>
              </Pressable>
              <Pressable
                onPress={saveEdit}
                style={[styles.saveBtn, { backgroundColor: theme.colors.accent }]}
              >
                <Text style={{ fontFamily: theme.fonts.mono, fontSize: 12, fontWeight: '800', color: '#fff' }}>
                  {t('collection.saveChanges')}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              <View style={styles.titleRow}>
                <Text style={{ fontSize: 20, fontWeight: '900', color: theme.colors.text, flex: 1 }}>
                  {collection.title}
                </Text>
                <View style={styles.visPill}>
                  {collection.isPublic ? (
                    <IconGlobe size={13} color={theme.colors.muted} />
                  ) : (
                    <IconLock size={13} color={theme.colors.muted} />
                  )}
                  <Text style={{ fontFamily: theme.fonts.mono, fontSize: 10.5, color: theme.colors.muted }}>
                    {collection.isPublic ? t('common.public') : t('common.private')}
                  </Text>
                </View>
              </View>
              {collection.description ? (
                <Text style={{ fontSize: 13.5, color: theme.colors.muted, lineHeight: 20 }}>
                  {collection.description}
                </Text>
              ) : null}
              <View style={styles.metaBar}>
                <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, color: theme.colors.accent }}>
                  {items.length === 1
                    ? t('collection.releaseSingular', { count: items.length })
                    : t('collection.releasePlural', { count: items.length })}
                </Text>
                <Pressable
                  onPress={() => setShowAddPicker((prev) => !prev)}
                  style={[
                    styles.addToggleBtn,
                    {
                      backgroundColor: showAddPicker
                        ? theme.colors.accentSoft
                        : theme.colors.surfaceAlt,
                      borderColor: showAddPicker ? theme.colors.accent : theme.colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: theme.fonts.mono,
                      fontSize: 11,
                      fontWeight: '800',
                      color: showAddPicker ? theme.colors.accent : theme.colors.text,
                    }}
                  >
                    {showAddPicker ? t('common.close') : t('collection.addReleaseBtn')}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>

        {/* Inline Add Release Picker */}
        {showAddPicker && (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.accent },
            ]}
          >
            <View
              style={[
                styles.searchBar,
                { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
              ]}
            >
              <IconSearch size={15} color={theme.colors.muted} />
              <TextInput
                value={addQuery}
                onChangeText={(txt) => {
                  setAddQuery(txt);
                  if (!txt.trim()) {
                    setAddMatches([]);
                    setAddSearching(false);
                  }
                }}
                placeholder={t('collection.addReleasePlaceholder')}
                placeholderTextColor={theme.colors.muted}
                style={[styles.searchInput, { color: theme.colors.text }]}
              />
              {addSearching ? (
                <ActivityIndicator size="small" color={theme.colors.accent} />
              ) : addQuery ? (
                <Pressable onPress={() => setAddQuery('')} hitSlop={8}>
                  <IconClose size={14} color={theme.colors.muted} />
                </Pressable>
              ) : null}
            </View>

            <View style={{ gap: 8 }}>
              {pickerCandidates.map((cand) => {
                const alreadyIn = collection.itemIds.some(
                  (cid) => cid === cand.id || itemIdAliases[cid] === cand.id
                );
                return (
                  <Pressable
                    key={cand.id}
                    onPress={() =>
                      alreadyIn
                        ? void removeItemFromCollection(collection.id, cand.id)
                        : void addItemToCollection(collection.id, cand.id)
                    }
                    style={[
                      styles.addRow,
                      {
                        backgroundColor: theme.colors.surfaceAlt,
                        borderColor: alreadyIn ? theme.colors.accent : theme.colors.border,
                      },
                    ]}
                  >
                    <ProceduralCover
                      seed={cand.coverSeed}
                      coverUrl={cand.coverUrl}
                      size={36}
                      borderRadius={5}
                    />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}>
                        {cand.title}
                      </Text>
                      <Text numberOfLines={1} style={{ fontSize: 11.5, color: theme.colors.muted }}>
                        {cand.artist}
                      </Text>
                    </View>
                    {alreadyIn ? (
                      <IconCheck size={15} color={theme.colors.accent} />
                    ) : (
                      <IconPlus size={15} color={theme.colors.muted} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {items.length === 0 ? (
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
            <Text style={{ fontSize: 14, fontWeight: '700', color: theme.colors.text }}>
              {t('collection.emptyTitle')}
            </Text>
            <Text style={{ fontSize: 12.5, color: theme.colors.muted, textAlign: 'center', marginTop: 4 }}>
              {t('collection.emptyBody')}
            </Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {items.map((item, idx) => (
              <View
                key={item.id}
                style={[
                  styles.tile,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                ]}
              >
                <Pressable
                  onPress={() => void removeItemFromCollection(collection.id, item.id)}
                  hitSlop={8}
                  style={[styles.removeBtn, { backgroundColor: theme.colors.surfaceAlt }]}
                  accessibilityLabel={t('collection.removeA11y', { title: item.title })}
                >
                  <IconClose size={12} color={theme.colors.muted} />
                </Pressable>

                <PhysicalMedia
                  format={resolveDefaultFormat(item.kind)}
                  coverSeed={item.coverSeed}
                  coverUrl={item.coverUrl}
                  size={78}
                  previewItem={item}
                />

                <Pressable
                  onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
                  style={{ width: '100%', alignItems: 'center', gap: 2 }}
                >
                  <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '800', color: theme.colors.text }}>
                    {item.title}
                  </Text>
                  <Text numberOfLines={1} style={{ fontSize: 11.5, color: theme.colors.muted }}>
                    {item.artist}
                  </Text>
                </Pressable>

                {items.length > 1 && (
                  <View style={styles.reorderRow}>
                    <Pressable
                      onPress={() => moveItem(idx, -1)}
                      disabled={idx === 0}
                      accessibilityLabel={t('collection.moveUpA11y')}
                      style={[
                        styles.reorderBtn,
                        {
                          backgroundColor: theme.colors.surfaceAlt,
                          borderColor: theme.colors.border,
                          opacity: idx === 0 ? 0.35 : 1,
                        },
                      ]}
                    >
                      <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: theme.colors.text }}>
                        ↑
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => moveItem(idx, 1)}
                      disabled={idx === items.length - 1}
                      accessibilityLabel={t('collection.moveDownA11y')}
                      style={[
                        styles.reorderBtn,
                        {
                          backgroundColor: theme.colors.surfaceAlt,
                          borderColor: theme.colors.border,
                          opacity: idx === items.length - 1 ? 0.35 : 1,
                        },
                      ]}
                    >
                      <Text style={{ fontFamily: theme.fonts.mono, fontSize: 11, fontWeight: '800', color: theme.colors.text }}>
                        ↓
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 60 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  scroll: { padding: 14, gap: 14 },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 15,
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  visPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  addToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  visToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  saveBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    maxWidth: '49%',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    gap: 8,
    position: 'relative',
  },
  removeBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  reorderRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  reorderBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
});

import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text,
  TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import {
  Collection, ago, createCollection, deleteCollection, loadCollectionItems, loadCollections,
  removeItemFromCollection,
} from '../../lib/collections';
import { Item, loadItems } from '../../lib/items';
import { supabase } from '../../lib/supabase';

type IconName = ComponentProps<typeof Ionicons>['name'];

type Tile = { id: string; name: string; count: number; covers: string[]; ago: string; fav?: boolean };

function Mosaic({ covers, fav }: { covers: string[]; fav?: boolean }) {
  if (covers.length === 0) {
    const icon: IconName = fav ? 'heart-outline' : 'albums-outline';
    return (
      <View style={[styles.mosaic, styles.mosaicEmpty]}>
        <Ionicons name={icon} size={34} color="#A09B92" />
      </View>
    );
  }
  return (
    <View style={styles.mosaic}>
      <Image source={{ uri: covers[0] }} style={styles.mainImg} resizeMode="cover" />
      <View style={styles.side}>
        {covers[1] ? <Image source={{ uri: covers[1] }} style={styles.sideImg} resizeMode="cover" /> : <View style={[styles.sideImg, styles.blank]} />}
        {covers[2] ? <Image source={{ uri: covers[2] }} style={styles.sideImg} resizeMode="cover" /> : <View style={[styles.sideImg, styles.blank]} />}
      </View>
    </View>
  );
}

export default function SavedScreen() {
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [open, setOpen] = useState<Tile | null>(null);
  const [openItems, setOpenItems] = useState<Item[]>([]);
  const [openLoading, setOpenLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const [cols, items] = await Promise.all([loadCollections(), loadItems()]);
    const favs = items.filter((i) => i.is_favorite);
    const favTile: Tile = {
      id: '__favs__',
      name: 'Favourites',
      count: favs.length,
      covers: favs.map((i) => i.url).filter((u): u is string => !!u).slice(0, 3),
      ago: '',
      fav: true,
    };
    const colTiles: Tile[] = cols.map((c: Collection) => ({
      id: c.id, name: c.name, count: c.count, covers: c.covers, ago: ago(c.created_at),
    }));
    setTiles([favTile, ...colTiles]);
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  async function create() {
    const name = newName.trim();
    if (!name) return;
    try {
      await createCollection(name);
      setNewName('');
      setCreating(false);
      await refresh();
    } catch (e: any) {
      Alert.alert('Could not create collection', e?.message ?? 'Please try again.');
    }
  }

  async function loadOpen(t: Tile) {
    setOpenLoading(true);
    if (t.fav) {
      const all = await loadItems();
      setOpenItems(all.filter((i) => i.is_favorite));
    } else {
      setOpenItems(await loadCollectionItems(t.id));
    }
    setOpenLoading(false);
  }

  function openTile(t: Tile) {
    setOpen(t);
    setOpenItems([]);
    loadOpen(t);
  }

  function closeOpen() {
    setOpen(null);
    refresh();
  }

  function confirmRemove(it: Item) {
    if (!open) return;
    const t = open;
    const msg = t.fav ? 'Remove from favourites?' : `Remove from "${t.name}"?`;
    Alert.alert(msg, it.name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            if (t.fav) {
              const { error } = await supabase.from('items').update({ is_favorite: false }).eq('id', it.id);
              if (error) throw error;
            } else {
              await removeItemFromCollection(t.id, it.id);
            }
            setOpenItems((prev) => prev.filter((x) => x.id !== it.id));
          } catch (e: any) {
            Alert.alert('Could not remove', e?.message ?? 'Please try again.');
          }
        },
      },
    ]);
  }

  function confirmDeleteCollection() {
    if (!open || open.fav) return;
    const t = open;
    Alert.alert('Delete this collection?', `${t.name}\n\nYour clothes stay in your wardrobe.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteCollection(t.id);
            setOpen(null);
            refresh();
          } catch (e: any) {
            Alert.alert('Could not delete', e?.message ?? 'Please try again.');
          }
        },
      },
    ]);
  }

  const q = query.trim().toLowerCase();
  const visible = q ? tiles.filter((t) => t.name.toLowerCase().includes(q)) : tiles;
  const gridData: (Tile | null)[] = visible.length % 2 === 1 ? [...visible, null] : visible;
  const itemGrid: (Item | null)[] = openItems.length % 2 === 1 ? [...openItems, null] : openItems;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Saved</Text>
        <Pressable style={styles.plus} onPress={() => setCreating(true)} accessibilityLabel="New collection">
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </Pressable>
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={18} color="#77736D" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search your collections"
          placeholderTextColor="#89857F"
          value={query}
          onChangeText={setQuery}
        />
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} />
      ) : visible.length === 0 ? (
        <Text style={styles.empty}>No collections match your search.</Text>
      ) : (
        <FlatList
          data={gridData}
          numColumns={2}
          keyExtractor={(t, idx) => (t ? t.id : `spacer-${idx}`)}
          contentContainerStyle={{ padding: 10, paddingBottom: 40 }}
          ListFooterComponent={
            tiles.length <= 1 ? (
              <Text style={styles.hint}>Tap + to create a collection, like "Maldives trip". Add clothes to it with the bookmark in your Wardrobe.</Text>
            ) :    undefined
          }
          renderItem={({ item }) =>
            item ? (
              <Pressable style={styles.tile} onPress={() => openTile(item)}>
                <Mosaic covers={item.covers} fav={item.fav} />
                <Text style={styles.tileName} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.tileMeta}>
                  {item.count} {item.count === 1 ? 'item' : 'items'}{item.ago ? `  ${item.ago}` : ''}
                </Text>
              </Pressable>
            ) : (
              <View style={styles.tile} />
            )
          }
        />
      )}

      {/* New collection */}
      <Modal visible={creating} transparent animationType="fade" onRequestClose={() => setCreating(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={() => setCreating(false)}>
            <Pressable style={styles.dialog} onPress={() => {}}>
              <Text style={styles.dialogTitle}>New collection</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Maldives trip"
                placeholderTextColor="#89857F"
                value={newName}
                onChangeText={setNewName}
                autoFocus
              />
              <Pressable style={styles.save} onPress={create}>
                <Text style={styles.saveText}>CREATE</Text>
              </Pressable>
              <Pressable onPress={() => setCreating(false)} style={{ paddingVertical: 10 }}>
                <Text style={{ color: '#e07b79', textAlign: 'center' }}>Cancel</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* Open a collection */}
      <Modal visible={!!open} animationType="slide" onRequestClose={closeOpen}>
        <SafeAreaView style={styles.screen}>
          <View style={styles.openHeader}>
            <Pressable onPress={closeOpen} hitSlop={10}>
              <Ionicons name="chevron-back" size={28} color="#171717" />
            </Pressable>
            <View style={{ flex: 1, paddingHorizontal: 8 }}>
              <Text style={styles.openTitle} numberOfLines={1}>{open?.name}</Text>
              <Text style={styles.tileMeta}>{openItems.length} {openItems.length === 1 ? 'item' : 'items'}</Text>
            </View>
            {open && !open.fav ? (
              <Pressable onPress={confirmDeleteCollection} hitSlop={10} accessibilityLabel="Delete collection">
                <Ionicons name="trash-outline" size={24} color="#C0392B" />
              </Pressable>
            ) : (
              <View style={{ width: 24 }} />
            )}
          </View>

          {openLoading ? (
            <ActivityIndicator style={{ marginTop: 40 }} />
          ) : openItems.length === 0 ? (
            <Text style={styles.empty}>
              {open?.fav
                ? 'No favourites yet. Tap the heart on a clothing item in your Wardrobe.'
                : 'Empty for now. Open an item in your Wardrobe and tap the bookmark to add it here.'}
            </Text>
          ) : (
            <FlatList
              data={itemGrid}
              numColumns={2}
              keyExtractor={(i, idx) => (i ? i.id : `spacer-${idx}`)}
              contentContainerStyle={{ padding: 10, paddingBottom: 40 }}
              ListFooterComponent={<Text style={styles.hint}>Long-press an item to remove it.</Text>}
              renderItem={({ item }) =>
                item ? (
                  <Pressable style={styles.card} onLongPress={() => confirmRemove(item)}>
                    <View style={styles.imgWrap}>
                      {item.url ? (
                        <Image source={{ uri: item.url }} style={styles.img} resizeMode="contain" />
                      ) : (
                        <View style={[styles.img, { backgroundColor: item.color }]} />
                      )}
                    </View>
                    <Text style={styles.tileName} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.tileMeta}>{item.category}</Text>
                  </Pressable>
                ) : (
                  <View style={styles.card} />
                )
              }
            />
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF9F6' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingBottom: 8 },
  title: { fontSize: 30, fontWeight: '600', color: '#171717' },
  plus: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#171717', alignItems: 'center', justifyContent: 'center' },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginVertical: 8,
    paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: '#D6D2CA', backgroundColor: '#FFFFFF',
  },
  searchInput: { flex: 1, paddingVertical: 12, fontSize: 15, color: '#171717' },
  empty: { textAlign: 'center', color: '#77736D', marginTop: 60, paddingHorizontal: 30 },
  hint: { textAlign: 'center', color: '#A09B92', fontSize: 12, marginTop: 14, paddingHorizontal: 20 },

  tile: { flex: 1, margin: 6 },
  mosaic: { height: 150, flexDirection: 'row', gap: 2, borderRadius: 20, overflow: 'hidden', backgroundColor: '#EFECE6' },
  mosaicEmpty: { alignItems: 'center', justifyContent: 'center' },
  mainImg: { flex: 2, backgroundColor: '#FFFFFF' },
  side: { flex: 1, gap: 2 },
  sideImg: { flex: 1, backgroundColor: '#FFFFFF' },
  blank: { backgroundColor: '#EFECE6' },
  tileName: { fontSize: 16, fontWeight: '600', color: '#171717', marginTop: 8 },
  tileMeta: { fontSize: 12, color: '#77736D', marginTop: 2 },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 420, backgroundColor: '#FAF9F6', borderRadius: 22, padding: 20, gap: 12 },
  dialogTitle: { fontSize: 20, fontWeight: '600', color: '#171717' },
  input: { backgroundColor: '#FFFFFF', borderRadius: 10, padding: 15, fontSize: 15, color: '#171717', borderWidth: 1, borderColor: '#E6E3DD' },
  save: { backgroundColor: '#171717', borderRadius: 10, padding: 16, alignItems: 'center' },
  saveText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', letterSpacing: 2.5 },

  openHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 8, paddingBottom: 6 },
  openTitle: { fontSize: 22, fontWeight: '600', color: '#171717' },
  card: { flex: 1, margin: 6 },
  imgWrap: { aspectRatio: 0.82, borderRadius: 14, overflow: 'hidden', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6E3DD' },
  img: { width: '100%', height: '100%' },
});
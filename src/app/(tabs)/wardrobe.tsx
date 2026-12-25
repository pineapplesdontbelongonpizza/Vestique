import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import type { ComponentProps } from 'react';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CATEGORIES, Item, MAX_ITEMS, PALETTE, WARMTH, loadItems } from '../../lib/items';
import { supabase } from '../../lib/supabase';

type IconName = ComponentProps<typeof Ionicons>['name'];

type Ai = {
  category: string | null;
  color: string | null;
  formality: number | null;
  warmth: number | null;
  embedding: number[] | null;
};

type Fields = { name: string; category: string; color: string; warmth: number };
type Draft = Fields & { uri: string; base64: string; ai: Ai | null };
type EditState = { item: Item; fields: Fields };
type Col = { id: string; name: string };

const BACKGROUND_API = 'http://20.20.12.89:8000';
const STALE_DAYS = 90;
const SERIF = Platform.select({ ios: 'Georgia', android: 'Georgia', default: 'Georgia' });

const SINGULAR: Record<string, string> = {
  Tops: 'top',
  Bottoms: 'bottoms',
  Dresses: 'dress',
  Outerwear: 'jacket',
  Shoes: 'shoes',
  Accessories: 'accessory',
};

async function processPhoto(uri: string): Promise<{ base64: string; ai: Ai }> {
  const result = await FileSystem.uploadAsync(`${BACKGROUND_API}/process`, uri, {
    fieldName: 'file',
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.MULTIPART,
    mimeType: 'image/jpeg',
  });
  if (result.status !== 200) throw new Error(`Server error (${result.status})`);
  const json: any = JSON.parse(result.body);
  if (!json.image_base64 || json.image_base64.length < 1000) {
    throw new Error('The server returned an empty image.');
  }
  const a: any = json.analysis ?? json;
  const emb = a.embedding ?? json.embedding ?? null;
  const ai: Ai = {
    category: typeof a.category === 'string' ? a.category : null,
    color: typeof a.color === 'string' ? a.color : null,
    formality: typeof a.formality === 'number' ? a.formality : null,
    warmth: typeof a.warmth === 'number' ? a.warmth : null,
    embedding: Array.isArray(emb) ? (emb as number[]) : null,
  };
  return { base64: json.image_base64 as string, ai };
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Days since the item was last worn (or since it was added, if never worn)
function idleDays(it: Item): number | null {
  const ref = it.last_worn ?? it.created_at;
  if (!ref) return null;
  const t = new Date(ref).getTime();
  if (isNaN(t)) return null;
  return Math.floor((Date.now() - t) / 86400000);
}

function isStale(it: Item): boolean {
  const d = idleDays(it);
  return d !== null && d >= STALE_DAYS;
}

function idleLabel(it: Item): string {
  const d = idleDays(it);
  if (d === null) return '';
  const months = Math.floor(d / 30);
  const span = months >= 1 ? `${months} month${months === 1 ? '' : 's'}` : `${d} days`;
  return it.last_worn ? `Last worn ${span} ago` : `Never worn, added ${span} ago`;
}

function FormFields({ v, onChange }: { v: Fields; onChange: (p: Partial<Fields>) => void }) {
  return (
    <>
      <TextInput
        style={styles.input}
        placeholder="Name (e.g. Blue denim jacket)"
        placeholderTextColor="#89857F"
        value={v.name}
        onChangeText={(t) => onChange({ name: t })}
      />

      <Text style={styles.label}>Category</Text>
      <View style={styles.chips2}>
        {CATEGORIES.map((c) => (
          <Pressable key={c} onPress={() => onChange({ category: c })} style={[styles.chip, v.category === c && styles.chipActive]}>
            <Text style={[styles.chipText, v.category === c && styles.chipTextActive]}>{c}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Main colour</Text>
      <View style={styles.chips2}>
        {PALETTE.map((p) => (
          <Pressable
            key={p.hex}
            onPress={() => onChange({ color: p.hex })}
            accessibilityLabel={p.name}
            style={[styles.swatch, { backgroundColor: p.hex }, v.color === p.hex && styles.swatchOn]}
          />
        ))}
      </View>

      <Text style={styles.label}>How warm is it?</Text>
      <View style={styles.chips2}>
        {WARMTH.map((w) => (
          <Pressable key={w.v} onPress={() => onChange({ warmth: w.v })} style={[styles.chip, v.warmth === w.v && styles.chipActive]}>
            <Text style={[styles.chipText, v.warmth === w.v && styles.chipTextActive]}>{w.l}</Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

function MenuRow({ label, icon, onPress, danger }: { label: string; icon: IconName; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable style={({ pressed }) => [styles.menuRow, pressed && { backgroundColor: '#F1EFEA' }]} onPress={onPress}>
      <Text style={[styles.menuText, danger && { color: '#C0392B' }]}>{label}</Text>
      <Ionicons name={icon} size={22} color={danger ? '#C0392B' : '#171717'} />
    </Pressable>
  );
}

export default function WardrobeScreen() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('All');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [processing, setProcessing] = useState(false);

  const [selected, setSelected] = useState<Item | null>(null);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [pickerFor, setPickerFor] = useState<Item | null>(null);
  const [cols, setCols] = useState<Col[]>([]);
  const [newCol, setNewCol] = useState('');
  const [cleanupOpen, setCleanupOpen] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setItems(await loadItems());
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  /* ---------- adding a new item (AI) ---------- */

  function addItem() {
    if (processing) return;
    if (items.length >= MAX_ITEMS) {
      return Alert.alert('Wardrobe full', `You can store up to ${MAX_ITEMS} items.`);
    }
    Alert.alert('Add clothing', 'Tip: photograph it flat on a plain, light surface.', [
      { text: 'Take photo', onPress: () => pickImage('camera') },
      { text: 'Choose from gallery', onPress: () => pickImage('gallery') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  async function pickImage(from: 'camera' | 'gallery') {
    const perm =
      from === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      return Alert.alert('Permission needed', 'Please allow access in your phone settings.');
    }
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    };
    const res =
      from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled) return;

    setProcessing(true);
    try {
      const small = await ImageManipulator.manipulateAsync(res.assets[0].uri, [{ resize: { width: 800 } }], {
        compress: 0.7,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      });
      if (!small.base64) throw new Error('Could not read the photo. Try again.');

      let base64 = small.base64;
      let preview = small.uri;
      let ai: Ai | null = null;
      let ok = false;
      try {
        const out = await processPhoto(small.uri);
        base64 = out.base64;
        ai = out.ai;
        preview = `data:image/jpeg;base64,${base64}`;
        ok = true;
      } catch (e) {
        console.log('PROCESS failed:', e);
      }

      let category = 'Tops';
      let color = PALETTE[0].hex;
      let warmth = 2;
      let name = '';
      if (ai) {
        if (ai.category && CATEGORIES.includes(ai.category)) category = ai.category;
        const pal = PALETTE.find((p) => p.name.toLowerCase() === (ai?.color ?? '').toLowerCase());
        if (pal) color = pal.hex;
        if (ai.warmth && ai.warmth >= 1 && ai.warmth <= 3) warmth = ai.warmth;
        const colorName = pal ? pal.name : '';
        name = `${colorName} ${SINGULAR[category] ?? ''}`.trim();
      }

      setDraft({ uri: preview, base64, name, category, color, warmth, ai });
      if (!ok) {
        Alert.alert(
          'AI server not reached',
          'Your original photo will be used and you can fill in the details yourself. Check the server is running and the phone and laptop are on the same network.'
        );
      }
    } catch (e: any) {
      Alert.alert('Could not read the photo', e?.message ?? 'Please try again.');
    }
    setProcessing(false);
  }

  async function save() {
    if (!draft) return;
    if (!draft.name.trim()) return Alert.alert('Add a name', 'For example: Blue denim jacket');
    setSaving(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new Error('Please log in again.');

      const bytes = b64ToBytes(draft.base64);
      if (bytes.length < 1000) throw new Error('The photo came out empty. Try again.');
      if (bytes.length > 500 * 1024) throw new Error('The photo is too large. Try a smaller one.');

      const path = `${uid}/${Date.now()}.jpg`;
      const up = await supabase.storage.from('clothes').upload(path, bytes, { contentType: 'image/jpeg' });
      if (up.error) throw up.error;

      const ai = draft.ai;
      const ins = await supabase.from('items').insert({
        name: draft.name.trim(),
        category: draft.category,
        color: draft.color,
        warmth: draft.warmth,
        image_path: path,
        embedding: ai?.embedding ?? null,
        ai_category: ai?.category ?? null,
        ai_color: ai?.color ?? null,
        ai_formality: ai?.formality != null ? String(ai.formality) : null,
        ai_warmth: ai?.warmth != null ? String(ai.warmth) : null,
      });
      if (ins.error) {
        await supabase.storage.from('clothes').remove([path]);
        throw ins.error;
      }
      setDraft(null);
      await refresh();
    } catch (e: any) {
      Alert.alert('Could not save', e?.message ?? 'Please try again.');
    }
    setSaving(false);
  }

  /* ---------- item actions: edit, favourite, collection, remove ---------- */

  function patchItem(id: string, patch: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    setSelected((s) => (s && s.id === id ? { ...s, ...patch } : s));
  }

  async function toggleFav(it: Item) {
    const next = !it.is_favorite;
    patchItem(it.id, { is_favorite: next });
    const { error } = await supabase.from('items').update({ is_favorite: next }).eq('id', it.id);
    if (error) {
      patchItem(it.id, { is_favorite: !next });
      Alert.alert('Could not update favourite', error.message);
    }
  }

  function openEdit(it: Item) {
    setSelected(null);
    setEdit({ item: it, fields: { name: it.name, category: it.category, color: it.color, warmth: it.warmth } });
  }

  async function saveEdit() {
    if (!edit) return;
    const f = edit.fields;
    if (!f.name.trim()) return Alert.alert('Add a name', 'For example: Blue denim jacket');
    setSaving(true);
    const patch = { name: f.name.trim(), category: f.category, color: f.color, warmth: f.warmth };
    const { error } = await supabase.from('items').update(patch).eq('id', edit.item.id);
    setSaving(false);
    if (error) return Alert.alert('Could not save', error.message);
    patchItem(edit.item.id, patch);
    setEdit(null);
  }

  async function openCollections(it: Item) {
    setSelected(null);
    setNewCol('');
    const { data } = await supabase.from('collections').select('id,name').order('created_at', { ascending: false });
    setCols((data as Col[]) ?? []);
    setPickerFor(it);
  }

  async function addToCollection(it: Item, colId: string, colName: string) {
    const { data: existing } = await supabase
      .from('collection_entries')
      .select('id')
      .eq('collection_id', colId)
      .eq('item_id', it.id)
      .limit(1);
    if (existing && existing.length > 0) {
      setPickerFor(null);
      return Alert.alert('Already there', `${it.name} is already in "${colName}".`);
    }
    const { error } = await supabase.from('collection_entries').insert({ collection_id: colId, item_id: it.id });
    if (error) return Alert.alert('Could not add', error.message);
    setPickerFor(null);
    Alert.alert('Added', `Saved to "${colName}".`);
  }

  async function createAndAdd(it: Item) {
    const name = newCol.trim();
    if (!name) return;
    const { data, error } = await supabase.from('collections').insert({ name }).select('id,name').single();
    if (error || !data) return Alert.alert('Could not create collection', error?.message ?? 'Please try again.');
    await addToCollection(it, (data as Col).id, (data as Col).name);
  }

  function confirmRemove(it: Item) {
    Alert.alert('Remove from your wardrobe?', `${it.name}\n\nThis only removes it from the app.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          if (it.image_path) await supabase.storage.from('clothes').remove([it.image_path]);
          await supabase.from('items').delete().eq('id', it.id);
          setSelected(null);
          refresh();
        },
      },
    ]);
  }

  /* ---------- derived ---------- */

  const shown = filter === 'All' ? items : items.filter((i) => i.category === filter);
  const grid: (Item | null)[] = shown.length % 2 === 1 ? [...shown, null] : shown;
  const stale = items.filter(isStale);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {/* Row 1: title and add button */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Wardrobe</Text>
          <Text style={styles.count}>{items.length} of {MAX_ITEMS} pieces</Text>
        </View>
        <Pressable style={styles.plus} onPress={addItem} accessibilityLabel="Add clothing">
          {processing ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="add" size={28} color="#FFFFFF" />}
        </Pressable>
      </View>

      {/* Row 2: All filter and unworn-clothes icon */}
      <View style={styles.toolbar}>
        <Pressable style={styles.filterBtn} onPress={() => setFilterOpen((o) => !o)} accessibilityLabel="Filter">
          <Text style={styles.filterText}>{filter}</Text>
          <Ionicons name={filterOpen ? 'chevron-up' : 'chevron-down'} size={16} color="#171717" />
        </Pressable>
        <Pressable style={styles.iconPill} onPress={() => setCleanupOpen(true)} accessibilityLabel="Clothes you have not worn">
          <Ionicons name="leaf-outline" size={21} color="#171717" />
          {stale.length > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{stale.length}</Text>
            </View>
          )}
        </Pressable>
      </View>

      {filterOpen && (
        <View style={styles.dropdown}>
          {['All', ...CATEGORIES].map((c, idx, arr) => {
            const n = c === 'All' ? items.length : items.filter((i) => i.category === c).length;
            return (
              <Pressable
                key={c}
                style={[styles.dropRow, idx < arr.length - 1 && styles.dropDivider]}
                onPress={() => { setFilter(c); setFilterOpen(false); }}
              >
                <Text style={[styles.dropText, filter === c && { fontWeight: '700' }]}>{c}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={styles.dropCount}>{n}</Text>
                  {filter === c ? <Ionicons name="checkmark" size={18} color="#171717" /> : <View style={{ width: 18 }} />}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {processing && <Text style={styles.banner}>Removing background and reading your clothes... this can take a few seconds.</Text>}

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} />
      ) : shown.length === 0 ? (
        <Text style={styles.empty}>Nothing here yet. Tap + to add your first piece.</Text>
      ) : (
        <FlatList
          data={grid}
          numColumns={2}
          keyExtractor={(it, idx) => (it ? it.id : `spacer-${idx}`)}
          contentContainerStyle={{ padding: 10, paddingBottom: 40 }}
          renderItem={({ item }) =>
            item ? (
              <Pressable style={styles.tile} onPress={() => setSelected(item)}>
                <View style={styles.imgWrap}>
                  {item.url ? (
                    <Image source={{ uri: item.url }} style={styles.img} resizeMode="contain" />
                  ) : (
                    <View style={[styles.img, { backgroundColor: item.color }]} />
                  )}
                  {item.is_favorite ? (
                    <View style={styles.heartBadge}>
                      <Ionicons name="heart" size={14} color="#e07b79" />
                    </View>
                  ) : null}
                </View>
              </Pressable>
            ) : (
              <View style={styles.tile} />
            )
          }
        />
      )}

      {/* Preview: tap an item */}
      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <Pressable style={styles.backdrop} onPress={() => setSelected(null)}>
          {selected && (
            <Pressable style={styles.previewWrap} onPress={() => {}}>
              <View style={styles.previewCard}>
                {selected.url ? (
                  <Image source={{ uri: selected.url }} style={styles.previewImg} resizeMode="contain" />
                ) : (
                  <View style={[styles.previewImg, { backgroundColor: selected.color }]} />
                )}
                <View style={styles.previewCaption}>
                  <Text style={styles.previewName} numberOfLines={1}>{selected.name}</Text>
                  <Text style={styles.previewCat}>{selected.category}</Text>
                </View>
              </View>
              <View style={styles.menu}>
                <MenuRow label="Edit details" icon="pencil-outline" onPress={() => openEdit(selected)} />
                <View style={styles.menuLine} />
                <MenuRow
                  label={selected.is_favorite ? 'Remove from favourites' : 'Add to favourites'}
                  icon={selected.is_favorite ? 'heart' : 'heart-outline'}
                  onPress={() => toggleFav(selected)}
                />
                <View style={styles.menuLine} />
                <MenuRow label="Add to collection" icon="bookmark-outline" onPress={() => openCollections(selected)} />
                <View style={styles.menuLine} />
                <MenuRow label="Remove from wardrobe" icon="trash-outline" danger onPress={() => confirmRemove(selected)} />
              </View>
            </Pressable>
          )}
        </Pressable>
      </Modal>

      {/* Pick a collection */}
      <Modal visible={!!pickerFor} transparent animationType="fade" onRequestClose={() => setPickerFor(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPickerFor(null)}>
          {pickerFor && (
            <Pressable style={styles.sheet} onPress={() => {}}>
              <Text style={styles.sheetTitle}>Add to collection</Text>
              <ScrollView style={{ maxHeight: 240 }} keyboardShouldPersistTaps="handled">
                {cols.length === 0 ? (
                  <Text style={styles.sheetEmpty}>No collections yet. Create your first one below.</Text>
                ) : (
                  cols.map((c) => (
                    <Pressable key={c.id} style={styles.colRow} onPress={() => addToCollection(pickerFor, c.id, c.name)}>
                      <Text style={styles.menuText}>{c.name}</Text>
                      <Ionicons name="add-circle-outline" size={22} color="#171717" />
                    </Pressable>
                  ))
                )}
              </ScrollView>
              <TextInput
                style={styles.input}
                placeholder="New collection, e.g. Maldives trip"
                placeholderTextColor="#89857F"
                value={newCol}
                onChangeText={setNewCol}
              />
              <Pressable style={styles.save} onPress={() => createAndAdd(pickerFor)}>
                <Text style={styles.saveText}>CREATE AND ADD</Text>
              </Pressable>
              <Pressable onPress={() => setPickerFor(null)} style={{ paddingVertical: 8 }}>
                <Text style={{ color: '#e07b79', textAlign: 'center' }}>Cancel</Text>
              </Pressable>
            </Pressable>
          )}
        </Pressable>
      </Modal>

      {/* Edit an item */}
      <Modal visible={!!edit} animationType="slide" onRequestClose={() => setEdit(null)}>
        {edit && (
          <ScrollView style={styles.modal} contentContainerStyle={{ padding: 20, paddingTop: 56, gap: 14 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>Edit item</Text>
            {edit.item.url ? <Image source={{ uri: edit.item.url }} style={styles.preview} resizeMode="contain" /> : null}
            <FormFields v={edit.fields} onChange={(p) => setEdit({ ...edit, fields: { ...edit.fields, ...p } })} />
            <Pressable style={styles.save} onPress={saveEdit} disabled={saving}>
              {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>SAVE CHANGES</Text>}
            </Pressable>
            <Pressable onPress={() => setEdit(null)} style={{ paddingVertical: 10 }}>
              <Text style={{ color: '#e07b79', textAlign: 'center' }}>Cancel</Text>
            </Pressable>
          </ScrollView>
        )}
      </Modal>

      {/* New item (after photo) */}
      <Modal visible={!!draft} animationType="slide" onRequestClose={() => setDraft(null)}>
        {draft && (
          <ScrollView style={styles.modal} contentContainerStyle={{ padding: 20, paddingTop: 56, gap: 14 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>New item</Text>
            <Image source={{ uri: draft.uri }} style={styles.preview} resizeMode="contain" />
            {draft.ai ? <Text style={styles.aiNote}>AI filled these in. Please correct anything that is wrong.</Text> : null}
            <FormFields v={draft} onChange={(p) => setDraft({ ...draft, ...p })} />
            <Pressable style={styles.save} onPress={save} disabled={saving}>
              {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>SAVE TO WARDROBE</Text>}
            </Pressable>
            <Pressable onPress={() => setDraft(null)} style={{ paddingVertical: 10 }}>
              <Text style={{ color: '#e07b79', textAlign: 'center' }}>Cancel</Text>
            </Pressable>
          </ScrollView>
        )}
      </Modal>

      {/* Clean-out: long-unworn pieces */}
      <Modal visible={cleanupOpen} animationType="slide" onRequestClose={() => setCleanupOpen(false)}>
        <SafeAreaView style={styles.screen}>
          <View style={styles.cleanHeader}>
            <Pressable onPress={() => setCleanupOpen(false)} hitSlop={10}>
              <Ionicons name="chevron-back" size={28} color="#171717" />
            </Pressable>
            <Text style={styles.cleanTitle}>Time for a clean-out?</Text>
            <View style={{ width: 28 }} />
          </View>
          <Text style={styles.cleanIntro}>
            You haven't worn these in 3+ months. Consider donating them, passing them to a friend, or recycling them. Tap Remove to take them off your digital wardrobe.
          </Text>
          {stale.length === 0 ? (
            <Text style={styles.empty}>All clear. Everything has been worn recently.</Text>
          ) : (
            <FlatList
              data={stale}
              keyExtractor={(i) => i.id}
              contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 10 }}
              renderItem={({ item }) => (
                <View style={styles.cleanRow}>
                  {item.url ? (
                    <Image source={{ uri: item.url }} style={styles.cleanImg} resizeMode="contain" />
                  ) : (
                    <View style={[styles.cleanImg, { backgroundColor: item.color }]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cleanName} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.cleanMeta}>{idleLabel(item)}</Text>
                  </View>
                  <Pressable style={styles.removeBtn} onPress={() => confirmRemove(item)}>
                    <Text style={styles.removeText}>Remove</Text>
                  </Pressable>
                </View>
              )}
            />
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF9F6' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 10 },
  title: { fontFamily: SERIF, fontSize: 36, fontWeight: '400', color: '#171717', letterSpacing: -0.8 },
  count: { fontSize: 13, color: '#8A857D', marginTop: 2, letterSpacing: 0.3 },
  banner: { textAlign: 'center', color: '#e07b79', paddingVertical: 6, fontSize: 13 },
  plus: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#171717', alignItems: 'center', justifyContent: 'center' },

  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingBottom: 10 },
  filterBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 18,
    borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6E3DD',
  },
  filterText: { fontSize: 14, fontWeight: '600', color: '#171717' },
  iconPill: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6E3DD',
    alignItems: 'center', justifyContent: 'center',
  },
  badge: {
    position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5,
    backgroundColor: '#e07b79', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FAF9F6',
  },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },

  dropdown: {
    marginHorizontal: 20, marginBottom: 8, backgroundColor: '#FFFFFF', borderRadius: 18,
    borderWidth: 1, borderColor: '#E6E3DD', overflow: 'hidden',
  },
  dropRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 18 },
  dropDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E6E3DD' },
  dropText: { fontSize: 15, color: '#171717' },
  dropCount: { fontSize: 13, color: '#A09B92' },
  empty: { textAlign: 'center', color: '#77736D', marginTop: 60, paddingHorizontal: 30 },

  tile: { flex: 1, margin: 6 },
  imgWrap: {
    aspectRatio: 0.82, borderRadius: 22, overflow: 'hidden', backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E6E3DD',
  },
  img: { width: '100%', height: '100%' },
  heartBadge: {
    position: 'absolute', top: 10, right: 10, width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center',
  },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  previewWrap: { width: '100%', maxWidth: 380, gap: 12 },
  previewCard: { borderRadius: 26, overflow: 'hidden', backgroundColor: '#FFFFFF' },
  previewImg: { width: '100%', aspectRatio: 0.9 },
  previewCaption: { paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E6E3DD' },
  previewName: { fontSize: 16, fontWeight: '600', color: '#171717' },
  previewCat: { fontSize: 12, color: '#77736D', marginTop: 2 },
  menu: { borderRadius: 22, backgroundColor: '#FAF9F6', overflow: 'hidden' },
  menuRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 18 },
  menuText: { fontSize: 16, color: '#171717' },
  menuLine: { height: StyleSheet.hairlineWidth, backgroundColor: '#D6D2CA' },

  sheet: { width: '100%', maxWidth: 420, backgroundColor: '#FAF9F6', borderRadius: 24, padding: 20, gap: 12 },
  sheetTitle: { fontFamily: SERIF, fontSize: 22, fontWeight: '400', color: '#171717' },
  sheetEmpty: { color: '#77736D', paddingVertical: 8 },
  colRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#D6D2CA',
  },

  modal: { flex: 1, backgroundColor: '#FAF9F6' },
  preview: { width: '100%', aspectRatio: 1, borderRadius: 18, backgroundColor: '#FFFFFF' },
  aiNote: { fontSize: 12, color: '#77736D', textAlign: 'center' },
  input: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 15, fontSize: 15, color: '#171717', borderWidth: 1, borderColor: '#E6E3DD' },
  label: { fontSize: 14, fontWeight: '600', color: '#171717' },
  chips2: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: '#171717' },
  chipActive: { backgroundColor: '#171717' },
  chipText: { color: '#171717', fontWeight: '600', fontSize: 13 },
  chipTextActive: { color: '#FAF9F6' },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: '#D6D2E3' },
  swatchOn: { borderWidth: 3, borderColor: '#e07b79' },
  save: { backgroundColor: '#171717', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 6 },
  saveText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', letterSpacing: 2.5 },

  cleanHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 8 },
  cleanTitle: { fontFamily: SERIF, fontSize: 22, fontWeight: '400', color: '#171717' },
  cleanIntro: { fontSize: 14, color: '#77736D', lineHeight: 20, paddingHorizontal: 20, paddingTop: 12 },
  cleanRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6E3DD',
  },
  cleanImg: { width: 64, height: 64, borderRadius: 12, backgroundColor: '#F4F2EC' },
  cleanName: { fontSize: 15, fontWeight: '600', color: '#171717' },
  cleanMeta: { fontSize: 12, color: '#77736D', marginTop: 2 },
  removeBtn: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: '#C0392B' },
  removeText: { color: '#C0392B', fontWeight: '600', fontSize: 13 },
});
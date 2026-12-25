import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Collection, loadCollectionItems, loadCollections } from '../../lib/collections';
import { Item, loadItems } from '../../lib/items';
import { currentPlace, getSavedPlace } from '../../lib/weather';

// Your laptop's IP on the current network. Change it if the network changes.
const STYLE_API = 'http://20.20.12.89:8001';

const OCCASIONS = ['Casual', 'College', 'Work', 'Date', 'Party', 'Formal'];
const MOODS = ['Cosy', 'Bold', 'Minimal', 'Elegant', 'Playful'];
const COLOURS: { name: string; hex: string }[] = [
  { name: 'Black', hex: '#111111' }, { name: 'White', hex: '#F7F7F7' }, { name: 'Grey', hex: '#8E8E8E' },
  { name: 'Beige', hex: '#D8C6A5' }, { name: 'Brown', hex: '#6B4A2F' }, { name: 'Navy', hex: '#1F2A44' },
  { name: 'Blue', hex: '#3B6FB6' }, { name: 'Green', hex: '#3C8D4F' }, { name: 'Olive', hex: '#6B7A3A' },
  { name: 'Yellow', hex: '#F2C94C' }, { name: 'Orange', hex: '#E67E22' }, { name: 'Red', hex: '#C62828' },
  { name: 'Maroon', hex: '#6D1F2F' }, { name: 'Pink', hex: '#E8A0BF' }, { name: 'Purple', hex: '#7E57C2' },
];
const IDEAS = [
  'Something effortlessly chic',
  'A cosy college look',
  'Rainy lunch, no black',
  'Polished office outfit',
  'Dinner date tonight',
  'Surprise me',
];

const INK = '#171717';
const MUTED = '#737373';
const LINE = '#E5E5E5';
const SOFT = '#F5F5F5';

type Place = { name: string; lat: number; lon: number };
type Wx = { temp: number; feels: number; wind: number; rain: number; hi: number; lo: number; code: number };
type Piece = { id: string; sub: string; colour: string; role: string };
type Result = { item_ids: string[]; pieces: Piece[]; why: string; score: number | null; match: number; features: number[] | null };
type Geo = { name: string; admin1?: string; country?: string; latitude: number; longitude: number };

const DEFAULT_PLACE: Place = { name: 'Shimla', lat: 31.1048, lon: 77.1734 };

async function geocode(name: string, count = 6): Promise<Geo[]> {
  try {
    const r = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=${count}&language=en&format=json`
    );
    const j = await r.json();
    return j.results ?? [];
  } catch {
    return [];
  }
}

async function fetchWx(lat: number, lon: number): Promise<Wx | null> {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,wind_speed_10m,weather_code` +
      `&daily=precipitation_probability_max,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    return {
      temp: j.current.temperature_2m,
      feels: j.current.apparent_temperature,
      wind: j.current.wind_speed_10m,
      code: j.current.weather_code,
      rain: j.daily.precipitation_probability_max?.[0] ?? 0,
      hi: j.daily.temperature_2m_max[0],
      lo: j.daily.temperature_2m_min[0],
    };
  } catch {
    return null;
  }
}

function wxText(code: number): string {
  if (code === 0) return 'Clear';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Showers';
  if (code <= 86) return 'Snow showers';
  return 'Thunderstorm';
}

async function placeFromSaved(p: any): Promise<Place | null> {
  if (!p) return null;
  const lat = p.latitude ?? p.lat;
  const lon = p.longitude ?? p.lon ?? p.lng;
  if (typeof lat === 'number' && typeof lon === 'number') return { name: p.name ?? 'Your location', lat, lon };
  if (p.name) {
    const g = await geocode(String(p.name), 1);
    if (g[0]) return { name: String(p.name), lat: g[0].latitude, lon: g[0].longitude };
  }
  return null;
}

function imgOf(it: any): string | undefined {
  return it?.url ?? it?.image_url ?? it?.imageUrl ?? it?.signedUrl ?? it?.signed_url ?? it?.photo_url ?? it?.uri ?? undefined;
}

function toPayload(it: any) {
  const emb = Array.isArray(it.embedding) ? it.embedding.map((v: number) => Math.round(v * 1e4) / 1e4) : null;
  return {
    id: String(it.id),
    name: it.name ?? '',
    category: it.category ?? '',
    ai_category: it.ai_category ?? '',
    color: it.color ?? it.ai_color ?? '',
    warmth: Number(it.warmth ?? it.ai_warmth ?? 2) || 2,
    embedding: emb,
  };
}

export default function StyleScreen() {
  const [place, setPlace] = useState<Place>(DEFAULT_PLACE);
  const [wx, setWx] = useState<Wx | null>(null);
  const [wxFailed, setWxFailed] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [cols, setCols] = useState<Collection[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [occasion, setOccasion] = useState<string | null>(null);
  const [mood, setMood] = useState<string | null>(null);
  const [colours, setColours] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [pool, setPool] = useState<Record<string, Item>>({});
  const [note, setNote] = useState('');
  const [liked, setLiked] = useState<Record<number, boolean>>({});
  const [seed, setSeed] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [colOpen, setColOpen] = useState(false);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeHits, setPlaceHits] = useState<Geo[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function loadWeatherFor(p: Place) {
    setPlace(p);
    setWx(null);
    setWxFailed(false);
    const w = await fetchWx(p.lat, p.lon);
    setWx(w);
    setWxFailed(!w);
  }

  useEffect(() => {
    (async () => {
      let p: Place | null = null;
      try {
        p = await placeFromSaved(await getSavedPlace());
        if (!p) p = await placeFromSaved(await currentPlace());
      } catch {
        p = null;
      }
      await loadWeatherFor(p ?? DEFAULT_PLACE);
    })();
  }, []);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [list, c] = await Promise.all([loadItems(), loadCollections()]);
        setItems(list);
        setCols(c);
      })();
    }, [])
  );

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (placeQuery.trim().length < 2) {
      setPlaceHits([]);
      return;
    }
    timer.current = setTimeout(async () => setPlaceHits(await geocode(placeQuery.trim())), 400);
  }, [placeQuery]);

  async function useMyLocation() {
    try {
      const p = await placeFromSaved(await currentPlace());
      if (p) {
        setPlaceOpen(false);
        await loadWeatherFor(p);
        return;
      }
    } catch {}
    setNote('Could not read your location. Search for your city instead.');
  }

  async function pickGeo(g: Geo) {
    setPlaceOpen(false);
    setPlaceQuery('');
    await loadWeatherFor({ name: g.name, lat: g.latitude, lon: g.longitude });
  }

  function toggleColour(n: string) {
    setColours((c) => (c.includes(n) ? c.filter((x) => x !== n) : c.length >= 3 ? c : [...c, n]));
  }
  function toggleSource(id: string) {
    setSources((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  async function gather(): Promise<Item[]> {
    if (sources.length === 0) return items;
    const map: Record<string, Item> = {};
    for (const id of sources) {
      const list = await loadCollectionItems(id);
      list.forEach((it) => { map[it.id] = it; });
    }
    return Object.values(map);
  }

  async function run(again: boolean) {
    if (busy) return;
    if (!wx) {
      setNote(wxFailed ? 'Weather could not load. Check your internet and pick a location.' : 'Still loading the weather...');
      return;
    }
    setBusy(true);
    setNote('');
    setLiked({});
    try {
      const src = await gather();
      if (src.length === 0) {
        setResults([]);
        setNote('There are no clothes in this selection yet.');
        return;
      }
      const nextSeed = again ? seed + 1 : 0;
      setSeed(nextSeed);
      const map: Record<string, Item> = {};
      src.forEach((it) => { map[it.id] = it; });
      setPool(map);

      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), 30000);
      const res = await fetch(`${STYLE_API}/style`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          items: src.map(toPayload),
          weather: { temp: wx.temp, feels: wx.feels, rain: wx.rain, wind: wx.wind, hi: wx.hi, lo: wx.lo },
          occasion, mood, colors: colours, query: query.trim(), seed: nextSeed,
        }),
      });
      clearTimeout(to);
      if (!res.ok) throw new Error('bad status ' + res.status);
      const data = await res.json();
      setResults(data.outfits ?? []);
      setNote(data.message ?? '');
    } catch {
      setResults([]);
      setNote('Could not reach the stylist server. Run "python stylist.py" on your laptop, keep the phone on the same network, and check the IP at the top of style.tsx.');
    } finally {
      setBusy(false);
    }
  }

  async function sendFeedback(i: number, ok: boolean) {
    const r = results[i];
    if (!r?.features || liked[i] !== undefined) return;
    setLiked((l) => ({ ...l, [i]: ok }));
    try {
      await fetch(`${STYLE_API}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ features: r.features, liked: ok }),
      });
    } catch {}
  }

  const filterCount = (occasion ? 1 : 0) + (mood ? 1 : 0) + colours.length;
  const selectedCols = cols.filter((c) => sources.includes((c as any).id));
  const summary = [occasion, mood, ...colours].filter(Boolean).join(' · ');

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Header: one tidy row */}
        <View style={s.head}>
          <Text style={s.title}>Style Me</Text>
          <View style={s.row}>
            <Pressable style={s.pill} onPress={() => setPlaceOpen(true)}>
              <Ionicons name="location-outline" size={15} color={INK} />
              <Text style={s.pillText} numberOfLines={1}>{place.name}</Text>
              <Ionicons name="chevron-down" size={14} color={MUTED} />
            </Pressable>
            <Pressable style={[s.pill, filterCount > 0 && s.pillOn]} onPress={() => setFiltersOpen(true)}>
              <Ionicons name="options-outline" size={15} color={filterCount > 0 ? '#fff' : INK} />
              <Text style={[s.pillText, filterCount > 0 && { color: '#fff' }]}>
                {filterCount > 0 ? `Filters · ${filterCount}` : 'Filters'}
              </Text>
            </Pressable>
          </View>
          <Text style={s.wx}>
            {wx
              ? `${Math.round(wx.temp)}° · feels ${Math.round(wx.feels)}° · ${wxText(wx.code)} · ${Math.round(wx.rain)}% rain`
              : wxFailed ? 'Weather unavailable' : 'Loading weather...'}
          </Text>
          {summary ? <Text style={s.summary}>{summary}</Text> : null}
        </View>

        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {busy && <ActivityIndicator style={{ marginTop: 40 }} color={INK} />}

          {!busy && results.length === 0 && (
            <View>
              <Text style={s.hint}>Tell me the plan, or pick a filter. I only use clothes you own.</Text>
              <View style={s.ideas}>
                {IDEAS.map((t) => (
                  <Pressable key={t} style={s.idea} onPress={() => setQuery(t)}>
                    <Text style={s.ideaText}>{t}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {note ? <Text style={s.note}>{note}</Text> : null}

          {!busy && results.map((r, i) => (
            <View key={i} style={s.card}>
              <View style={s.cardHead}>
                <Text style={s.cardTitle}>Outfit {i + 1}</Text>
                <View style={s.badge}><Text style={s.badgeText}>{r.match}% match</Text></View>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {r.pieces.map((p) => {
                  const uri = imgOf(pool[p.id]);
                  return (
                    <View key={p.id} style={s.tile}>
                      {uri ? (
                        <Image source={{ uri }} style={s.img} resizeMode="contain" />
                      ) : (
                        <View style={[s.img, s.imgEmpty]}><Ionicons name="shirt-outline" size={28} color={MUTED} /></View>
                      )}
                      <Text style={s.tileText} numberOfLines={1}>{p.sub}</Text>
                    </View>
                  );
                })}
              </ScrollView>
              <Text style={s.why}>{r.why}</Text>
              <View style={s.fb}>
                <Pressable onPress={() => sendFeedback(i, true)} style={s.fbBtn}>
                  <Ionicons name={liked[i] === true ? 'thumbs-up' : 'thumbs-up-outline'} size={20} color={INK} />
                </Pressable>
                <Pressable onPress={() => sendFeedback(i, false)} style={s.fbBtn}>
                  <Ionicons name={liked[i] === false ? 'thumbs-down' : 'thumbs-down-outline'} size={20} color={INK} />
                </Pressable>
                {liked[i] !== undefined && <Text style={s.thanks}>Thanks, I will learn from this</Text>}
              </View>
            </View>
          ))}

          {!busy && results.length > 0 && (
            <Pressable style={s.again} onPress={() => run(true)}>
              <Ionicons name="refresh" size={16} color={INK} />
              <Text style={s.againText}>Show different looks</Text>
            </Pressable>
          )}
        </ScrollView>

        {/* Bottom search bar */}
        <View style={s.bar}>
          {selectedCols.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
              {selectedCols.map((c) => (
                <Pressable key={(c as any).id} style={s.srcChip} onPress={() => toggleSource((c as any).id)}>
                  <Text style={s.srcText}>{(c as any).name ?? (c as any).title ?? 'Collection'}</Text>
                  <Ionicons name="close" size={14} color="#fff" />
                </Pressable>
              ))}
            </ScrollView>
          )}
          <View style={s.inputRow}>
            <Pressable style={s.plus} onPress={() => setColOpen(true)}>
              <Ionicons name="add" size={24} color={INK} />
            </Pressable>
            <TextInput
              style={s.input}
              value={query}
              onChangeText={setQuery}
              placeholder="What's the plan today?"
              placeholderTextColor={MUTED}
              returnKeyType="send"
              onSubmitEditing={() => run(false)}
            />
            <Pressable style={s.send} onPress={() => run(false)}>
              <Ionicons name="arrow-up" size={20} color="#fff" />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Filters sheet: everything in one place */}
      <Modal visible={filtersOpen} transparent animationType="slide" onRequestClose={() => setFiltersOpen(false)}>
        <Pressable style={s.overlay} onPress={() => setFiltersOpen(false)} />
        <View style={s.sheet}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>Filters</Text>
            <Pressable onPress={() => { setOccasion(null); setMood(null); setColours([]); }}>
              <Text style={s.link}>Reset</Text>
            </Pressable>
          </View>
          <ScrollView>
            <Text style={s.label}>Occasion</Text>
            <View style={s.wrap}>
              {OCCASIONS.map((o) => (
                <Pressable key={o} style={[s.chip, occasion === o && s.chipOn]} onPress={() => setOccasion(occasion === o ? null : o)}>
                  <Text style={[s.chipText, occasion === o && s.chipTextOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.label}>Mood</Text>
            <View style={s.wrap}>
              {MOODS.map((m) => (
                <Pressable key={m} style={[s.chip, mood === m && s.chipOn]} onPress={() => setMood(mood === m ? null : m)}>
                  <Text style={[s.chipText, mood === m && s.chipTextOn]}>{m}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.label}>Preferred colours (up to 3)</Text>
            <View style={s.wrap}>
              {COLOURS.map((c) => {
                const on = colours.includes(c.name);
                return (
                  <Pressable key={c.name} style={[s.chip, on && s.chipOn]} onPress={() => toggleColour(c.name)}>
                    <View style={[s.dot, { backgroundColor: c.hex }]} />
                    <Text style={[s.chipText, on && s.chipTextOn]}>{c.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
          <Pressable style={s.done} onPress={() => setFiltersOpen(false)}>
            <Text style={s.doneText}>Done</Text>
          </Pressable>
        </View>
      </Modal>

      {/* Location sheet */}
      <Modal visible={placeOpen} transparent animationType="slide" onRequestClose={() => setPlaceOpen(false)}>
        <Pressable style={s.overlay} onPress={() => setPlaceOpen(false)} />
        <View style={s.sheet}>
          <Text style={s.sheetTitle}>Choose location</Text>
          <TextInput
            style={s.search}
            value={placeQuery}
            onChangeText={setPlaceQuery}
            placeholder="Search a city"
            placeholderTextColor={MUTED}
            autoFocus
          />
          <Pressable style={s.listRow} onPress={useMyLocation}>
            <Ionicons name="navigate-outline" size={18} color={INK} />
            <Text style={s.listText}>Use my current location</Text>
          </Pressable>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 260 }}>
            {placeHits.map((g, i) => (
              <Pressable key={i} style={s.listRow} onPress={() => pickGeo(g)}>
                <Ionicons name="location-outline" size={18} color={MUTED} />
                <Text style={s.listText}>{[g.name, g.admin1, g.country].filter(Boolean).join(', ')}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={s.credit}>Weather data by Open-Meteo.com</Text>
        </View>
      </Modal>

      {/* Collection picker (the + button) */}
      <Modal visible={colOpen} transparent animationType="slide" onRequestClose={() => setColOpen(false)}>
        <Pressable style={s.overlay} onPress={() => setColOpen(false)} />
        <View style={s.sheet}>
          <Text style={s.sheetTitle}>Style from</Text>
          <ScrollView>
            <Pressable style={s.listRow} onPress={() => setSources([])}>
              <Ionicons name="shirt-outline" size={18} color={INK} />
              <Text style={[s.listText, { flex: 1 }]}>My whole wardrobe</Text>
              {sources.length === 0 && <Ionicons name="checkmark" size={20} color={INK} />}
            </Pressable>
            {cols.map((c) => {
              const id = (c as any).id as string;
              return (
                <Pressable key={id} style={s.listRow} onPress={() => toggleSource(id)}>
                  <Ionicons name="folder-outline" size={18} color={INK} />
                  <Text style={[s.listText, { flex: 1 }]}>{(c as any).name ?? (c as any).title ?? 'Collection'}</Text>
                  {sources.includes(id) && <Ionicons name="checkmark" size={20} color={INK} />}
                </Pressable>
              );
            })}
            {cols.length === 0 && <Text style={s.hint}>No collections yet. Create one from the Saved tab.</Text>}
          </ScrollView>
          <Pressable style={s.done} onPress={() => setColOpen(false)}>
            <Text style={s.doneText}>Done</Text>
          </Pressable>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  head: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 10 },
  title: { fontSize: 28, fontWeight: '700', color: INK, marginBottom: 10 },
  row: { flexDirection: 'row', gap: 8 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 20, backgroundColor: SOFT, maxWidth: 200,
  },
  pillOn: { backgroundColor: INK },
  pillText: { fontSize: 14, color: INK, fontWeight: '500' },
  wx: { marginTop: 10, fontSize: 13, color: MUTED },
  summary: { marginTop: 4, fontSize: 13, color: INK, fontWeight: '500' },
  body: { paddingHorizontal: 20, paddingBottom: 20 },
  hint: { color: MUTED, fontSize: 14, marginTop: 12, marginBottom: 12, lineHeight: 20 },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  idea: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 16, borderWidth: 1, borderColor: LINE },
  ideaText: { fontSize: 13, color: INK },
  note: { color: MUTED, fontSize: 13, lineHeight: 19, marginVertical: 12 },
  card: { borderWidth: 1, borderColor: LINE, borderRadius: 18, padding: 14, marginTop: 14 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: '600', color: INK },
  badge: { backgroundColor: SOFT, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 12, color: INK, fontWeight: '500' },
  tile: { width: 92, marginRight: 10 },
  img: { width: 92, height: 112, borderRadius: 12, backgroundColor: SOFT },
  imgEmpty: { alignItems: 'center', justifyContent: 'center' },
  tileText: { fontSize: 12, color: MUTED, marginTop: 4, textTransform: 'capitalize' },
  why: { fontSize: 13, color: INK, lineHeight: 19, marginTop: 10 },
  fb: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  fbBtn: { padding: 6 },
  thanks: { fontSize: 12, color: MUTED, marginLeft: 6 },
  again: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 16,
    paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: LINE,
  },
  againText: { fontSize: 14, color: INK, fontWeight: '500' },
  bar: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 10, borderTopWidth: 1, borderTopColor: LINE, backgroundColor: '#fff' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  plus: { width: 40, height: 40, borderRadius: 20, backgroundColor: SOFT, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, height: 44, borderRadius: 22, backgroundColor: SOFT, paddingHorizontal: 16, fontSize: 15, color: INK },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: INK, alignItems: 'center', justifyContent: 'center' },
  srcChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: INK, borderRadius: 16,
    paddingHorizontal: 12, paddingVertical: 6, marginRight: 8,
  },
  srcText: { color: '#fff', fontSize: 13 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20,
    maxHeight: '80%', paddingBottom: 28,
  },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: INK, marginBottom: 6 },
  link: { color: MUTED, fontSize: 14 },
  label: { fontSize: 13, color: MUTED, marginTop: 14, marginBottom: 8, fontWeight: '500' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 18, borderWidth: 1, borderColor: LINE,
  },
  chipOn: { backgroundColor: INK, borderColor: INK },
  chipText: { fontSize: 14, color: INK },
  chipTextOn: { color: '#fff' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: LINE },
  done: { marginTop: 16, backgroundColor: INK, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  doneText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  search: { height: 44, borderRadius: 12, backgroundColor: SOFT, paddingHorizontal: 14, fontSize: 15, color: INK, marginTop: 8 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13 },
  listText: { fontSize: 15, color: INK },
  credit: { fontSize: 11, color: MUTED, marginTop: 12 },
});

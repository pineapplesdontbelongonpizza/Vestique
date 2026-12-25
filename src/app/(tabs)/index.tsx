import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import PlacePicker from '../../components/PlacePicker';
import { CATEGORIES, Item, loadItems } from '../../lib/items';
import { explain, suggestOutfit } from '../../lib/recommend';
import { supabase } from '../../lib/supabase';
import { Place, Weather, adviceFor, currentPlace, describe, fetchWeather, getSavedPlace, savePlace } from '../../lib/weather';

type Outfit = { id: string; item_ids: string[]; worn_on: string };

const KEEP_DAYS = 49;
const SERIF = Platform.select({ ios: 'Georgia', android: 'Georgia', default: 'Georgia' });

const iso = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Still up? Let\'s plan tomorrow';
  if (h < 12) return 'Good morning, let\'s dress the day';
  if (h < 17) return 'Good afternoon, any plans tonight?';
  if (h < 21) return 'Going out?';
  return 'Planning tomorrow\'s look?';
}

function weekStart(offset: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - offset * 7);
  return d;
}

function firstName(user: any): string {
  const full = user?.user_metadata?.full_name ?? '';
  return full.split(' ')[0] || (user?.email ?? '').split('@')[0] || '';
}

function dayChips() {
  const out: { iso: string; top: string; bottom: string }[] = [];
  for (let n = 0; n < KEEP_DAYS; n++) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    out.push({
      iso: iso(d),
      top: n === 0 ? 'Today' : n === 1 ? 'Yest.' : d.toLocaleDateString('en-US', { weekday: 'short' }),
      bottom: d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' }),
    });
  }
  return out;
}

function Thumb({ item, size }: { item?: Item; size: number }) {
  const box = { width: size, height: size, borderRadius: 16, backgroundColor: item?.color ?? '#E6E3DD' };
  return item?.url ? <Image source={{ uri: item.url }} style={box} resizeMode="contain" /> : <View style={box} />;
}

export default function HomeScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [weatherFailed, setWeatherFailed] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [weekOffset, setWeekOffset] = useState(0);
  const [pick, setPick] = useState<Item[]>([]);

  const [builderOpen, setBuilderOpen] = useState(false);
  const [sel, setSel] = useState<Record<string, string>>({});
  const [dateIso, setDateIso] = useState(iso());
  const [savingFit, setSavingFit] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setName(firstName(data.user)));
    (async () => setPlace((await getSavedPlace()) ?? (await currentPlace())))();
  }, []);

  useEffect(() => {
    if (!place) return;
    setWeather(null);
    setWeatherFailed(false);
    fetchWeather(place).then((w) => {
      setWeather(w);
      setWeatherFailed(!w);
    });
  }, [place]);

  async function reload() {
    const [list, res] = await Promise.all([
      loadItems(),
      supabase.from('outfits').select('id,item_ids,worn_on').order('worn_on', { ascending: false }),
    ]);
    setItems(list);
    setOutfits((res.data as Outfit[]) ?? []);
  }

  useFocusEffect(
    useCallback(() => {
      supabase.auth.getUser().then(({ data }) => setName(firstName(data.user)));
      (async () => {
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - KEEP_DAYS);
        await supabase.from('outfits').delete().lt('worn_on', iso(cutoff));
        await reload();
      })();
    }, [])
  );

  useEffect(() => {
    setPick(suggestOutfit(items, weather));
  }, [items.length, weather?.temp, weather?.rainChance]);

  async function choosePlace(p: Place | null) {
    setPickerOpen(false);
    await savePlace(p);
    setPlace(p ?? (await currentPlace()));
  }

  // Saves an outfit for a date and updates wear counts. Returns true on success.
  async function recordWear(chosen: Item[], day: string): Promise<boolean> {
    if (!chosen.length) return false;
    const { error } = await supabase.from('outfits').insert({ item_ids: chosen.map((p) => p.id), worn_on: day });
    if (error) {
      Alert.alert('Could not save', error.message);
      return false;
    }
    await Promise.all(
      chosen.map((p) =>
        supabase
          .from('items')
          .update({
            wear_count: (p.wear_count ?? 0) + 1,
            last_worn: !p.last_worn || day > p.last_worn ? day : p.last_worn,
          })
          .eq('id', p.id)
      )
    );
    await reload();
    return true;
  }

  async function wearThis() {
    if (await recordWear(pick, iso())) {
      setWeekOffset(0);
      Alert.alert('Added to your lookbook', 'Great choice. Go get \'em.');
    }
  }

  function openBuilder() {
    setSel({});
    setDateIso(iso());
    setBuilderOpen(true);
  }

  function toggleSel(cat: string, id: string) {
    setSel((s) => {
      const next = { ...s };
      if (next[cat] === id) delete next[cat];
      else next[cat] = id;
      return next;
    });
  }

  async function saveBuilt() {
    const chosen = Object.values(sel)
      .map((id) => items.find((i) => i.id === id))
      .filter((i): i is Item => !!i);
    if (chosen.length < 2) return Alert.alert('Pick at least two pieces', 'For example a top and a bottom.');
    setSavingFit(true);
    const ok = await recordWear(chosen, dateIso);
    setSavingFit(false);
    if (ok) {
      setBuilderOpen(false);
      setWeekOffset(0);
      Alert.alert('Outfit added', 'It is in your lookbook.');
    }
  }

  function confirmDeleteOutfit(o: Outfit) {
    Alert.alert('Delete this outfit?', 'It will be removed from your lookbook.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('outfits').delete().eq('id', o.id);
          if (error) return Alert.alert('Could not delete', error.message);
          setOutfits((prev) => prev.filter((x) => x.id !== o.id));
        },
      },
    ]);
  }

  const start = weekStart(weekOffset);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const weekOutfits = outfits.filter((o) => {
    const d = new Date(o.worn_on + 'T00:00:00');
    return d >= start && d < end;
  });
  const weekLabel =
    weekOffset === 0
      ? 'This week'
      : `Week of ${start.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}`;
  const now = weather ? describe(weather.code) : null;
  const days = dayChips();

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>Hi, {name || 'there'}</Text>
            <Text style={styles.greet}>{greeting()}</Text>
          </View>
          <Pressable onPress={() => router.push('/profile' as any)} hitSlop={12} accessibilityLabel="Profile">
            <Ionicons name="person-circle-outline" size={36} color="#171717" />
          </Pressable>
        </View>

        <Pressable style={styles.weather} onPress={() => setPickerOpen(true)}>
          <Ionicons name={now?.icon ?? 'cloud-outline'} size={38} color="#171717" />
          <View style={{ flex: 1 }}>
            <View style={styles.placeRow}>
              <Ionicons name="location-outline" size={14} color="#77736D" />
              <Text style={styles.place}>{place?.name ?? 'Finding location...'}</Text>
              <Ionicons name="chevron-down" size={14} color="#77736D" />
            </View>
            {weather ? (
              <>
                <Text style={styles.temp}>{weather.temp}°C · {now?.label}</Text>
                <Text style={styles.muted}>
                  Feels {weather.feels}° · High {weather.max}° / Low {weather.min}° · {weather.rainChance}% rain
                </Text>
              </>
            ) : (
              <Text style={styles.muted}>
                {weatherFailed ? 'Weather unavailable. Tap to change location.' : 'Checking the weather...'}
              </Text>
            )}
            <Text style={styles.credit}>Weather data by Open-Meteo.com</Text>
          </View>
        </Pressable>

        {weather && (
          <>
            <Text style={styles.section}>Today's advice</Text>
            <View style={[styles.card, { gap: 12 }]}>
              {adviceFor(weather).map((a, i) => (
                <View key={i} style={styles.adviceRow}>
                  <View style={styles.adviceIcon}>
                    <Ionicons name={a.icon} size={18} color="#171717" />
                  </View>
                  <Text style={styles.adviceText}>{a.text}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        <Text style={styles.section}>Today's pick</Text>
        <View style={styles.card}>
          {items.length === 0 ? (
            <>
              <Text style={styles.why}>Your closet is empty for now. Add a few pieces and I'll start styling you right here.</Text>
              <Pressable style={styles.button} onPress={() => router.push('/wardrobe' as any)}>
                <Text style={styles.buttonText}>ADD CLOTHES</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.pickRow}>
                {pick.map((p) => (
                  <View key={p.id} style={{ flex: 1 }}>
                    {p.url ? (
                      <Image source={{ uri: p.url }} style={styles.pickImg} resizeMode="contain" />
                    ) : (
                      <View style={[styles.pickImg, { backgroundColor: p.color }]} />
                    )}
                  </View>
                ))}
              </View>
              <Text style={styles.why}>{explain(pick, weather)}</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  style={[styles.button, styles.ghost, { flex: 1 }]}
                  onPress={() => setPick(suggestOutfit(items, weather, pick.map((p) => p.id)))}
                >
                  <Text style={[styles.buttonText, { color: '#171717' }]}>SHUFFLE</Text>
                </Pressable>
                <Pressable style={[styles.button, { flex: 1 }]} onPress={wearThis}>
                  <Text style={styles.buttonText}>WEAR THIS</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>

        {items.length > 0 && (
          <Pressable style={styles.createBtn} onPress={openBuilder}>
            <Ionicons name="sparkles-outline" size={20} color="#e07b79" />
            <Text style={styles.createText}>Mix and match your own fit</Text>
            <Text style={styles.createSub}>any day</Text>
          </Pressable>
        )}

        <View style={styles.lookHeader}>
          <Text style={[styles.section, { marginTop: 0, marginBottom: 0 }]}>{weekLabel}'s lookbook</Text>
          <View style={{ flexDirection: 'row', gap: 14 }}>
            <Pressable disabled={weekOffset >= 6} onPress={() => setWeekOffset((w) => w + 1)} hitSlop={10}>
              <Ionicons name="chevron-back" size={22} color={weekOffset >= 6 ? '#C9C5BD' : '#171717'} />
            </Pressable>
            <Pressable disabled={weekOffset === 0} onPress={() => setWeekOffset((w) => w - 1)} hitSlop={10}>
              <Ionicons name="chevron-forward" size={22} color={weekOffset === 0 ? '#C9C5BD' : '#171717'} />
            </Pressable>
          </View>
        </View>
        {weekOutfits.length === 0 ? (
          <Text style={[styles.muted, { marginTop: 10 }]}>
            No looks yet. Tap "Wear this" or mix and match your own, and it will live here for 7 weeks.
          </Text>
        ) : (
          weekOutfits.map((o) => (
            <View key={o.id} style={[styles.card, { marginTop: 10, gap: 10 }]}>
              <View style={styles.lookTop}>
                <Text style={styles.muted}>
                  {new Date(o.worn_on + 'T00:00:00').toLocaleDateString('en-US', {
                    weekday: 'short', day: 'numeric', month: 'short',
                  })}
                </Text>
                <Pressable onPress={() => confirmDeleteOutfit(o)} hitSlop={10} accessibilityLabel="Delete outfit">
                  <Ionicons name="trash-outline" size={18} color="#A09B92" />
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {o.item_ids.map((id) => items.find((i) => i.id === id)).filter(Boolean).map((it) => (
                  <Thumb key={it!.id} item={it} size={64} />
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <PlacePicker visible={pickerOpen} onClose={() => setPickerOpen(false)} onPick={choosePlace} />

      {/* Outfit builder */}
      <Modal visible={builderOpen} animationType="slide" onRequestClose={() => setBuilderOpen(false)}>
        <SafeAreaView style={styles.screen}>
          <View style={styles.bHeader}>
            <Pressable onPress={() => setBuilderOpen(false)} hitSlop={10}>
              <Ionicons name="chevron-back" size={28} color="#171717" />
            </Pressable>
            <Text style={styles.bTitle}>Mix and match</Text>
            <View style={{ width: 28 }} />
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
            <Text style={styles.bLabel}>Which day?</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
              {days.map((d) => (
                <Pressable
                  key={d.iso}
                  onPress={() => setDateIso(d.iso)}
                  style={[styles.dayChip, dateIso === d.iso && styles.dayChipOn]}
                >
                  <Text style={[styles.dayTop, dateIso === d.iso && { color: '#FAF9F6' }]}>{d.top}</Text>
                  <Text style={[styles.dayBottom, dateIso === d.iso && { color: '#FAF9F6' }]}>{d.bottom}</Text>
                </Pressable>
              ))}
            </ScrollView>

            {CATEGORIES.map((cat) => {
              const list = items.filter((i) => i.category === cat);
              if (list.length === 0) return null;
              return (
                <View key={cat}>
                  <Text style={styles.bLabel}>{cat}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.itemRow}>
                    {list.map((it) => (
                      <Pressable
                        key={it.id}
                        onPress={() => toggleSel(cat, it.id)}
                        style={[styles.pickTile, sel[cat] === it.id && styles.pickTileOn]}
                      >
                        {it.url ? (
                          <Image source={{ uri: it.url }} style={styles.pickTileImg} resizeMode="contain" />
                        ) : (
                          <View style={[styles.pickTileImg, { backgroundColor: it.color }]} />
                        )}
                        {sel[cat] === it.id ? (
                          <View style={styles.tick}>
                            <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                          </View>
                        ) : null}
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              );
            })}

            <View style={{ paddingHorizontal: 20, marginTop: 24 }}>
              <Pressable style={styles.button} onPress={saveBuilt} disabled={savingFit}>
                <Text style={styles.buttonText}>{savingFit ? 'SAVING...' : 'ADD TO LOOKBOOK'}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF9F6' },
  content: { padding: 20, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  name: { fontFamily: SERIF, fontSize: 36, fontWeight: '400', color: '#171717', letterSpacing: -0.8 },
  greet: { fontSize: 13, color: '#8A857D', marginTop: 2, letterSpacing: 0.2 },
  weather: {
    flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#FFFFFF',
    borderRadius: 26, padding: 18, borderWidth: 1, borderColor: '#E6E3DD',
  },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 },
  place: { fontSize: 13, color: '#77736D' },
  temp: { fontFamily: SERIF, fontSize: 22, color: '#171717' },
  muted: { fontSize: 13, color: '#77736D', marginTop: 2 },
  credit: { fontSize: 10, color: '#A09B92', marginTop: 6 },
  section: { fontFamily: SERIF, fontSize: 22, fontWeight: '400', color: '#171717', marginTop: 28, marginBottom: 10 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 26, padding: 16, borderWidth: 1, borderColor: '#E6E3DD', gap: 14 },
  adviceRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  adviceIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#F4F2EC', alignItems: 'center', justifyContent: 'center' },
  adviceText: { flex: 1, fontSize: 14, color: '#171717', lineHeight: 20 },
  pickRow: { flexDirection: 'row', gap: 10 },
  pickImg: { width: '100%', aspectRatio: 1, borderRadius: 18, backgroundColor: '#F4F2EC' },
  why: { fontSize: 14, color: '#171717', lineHeight: 21 },
  button: { backgroundColor: '#171717', borderRadius: 16, padding: 15, alignItems: 'center' },
  ghost: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: '#171717' },
  buttonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', letterSpacing: 2 },
  createBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, padding: 16, borderRadius: 26,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6E3DD',
  },
  createText: { flex: 1, fontSize: 15, fontWeight: '600', color: '#171717' },
  createSub: { fontSize: 12, color: '#A09B92' },
  lookHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 28 },
  lookTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

  bHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 8 },
  bTitle: { fontFamily: SERIF, fontSize: 24, color: '#171717' },
  bLabel: { fontSize: 14, fontWeight: '600', color: '#171717', marginTop: 20, marginBottom: 10, paddingHorizontal: 20 },
  dayRow: { paddingHorizontal: 20, gap: 8 },
  dayChip: {
    alignItems: 'center', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 18,
    borderWidth: 1, borderColor: '#D6D2CA', backgroundColor: '#FFFFFF',
  },
  dayChipOn: { backgroundColor: '#171717', borderColor: '#171717' },
  dayTop: { fontSize: 12, fontWeight: '600', color: '#171717' },
  dayBottom: { fontSize: 11, color: '#77736D', marginTop: 2 },
  itemRow: { paddingHorizontal: 20, gap: 10 },
  pickTile: {
    width: 96, height: 120, borderRadius: 20, overflow: 'hidden', backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E6E3DD',
  },
  pickTileOn: { borderWidth: 2.5, borderColor: '#171717' },
  pickTileImg: { width: '100%', height: '100%' },
  tick: {
    position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11,
    backgroundColor: '#171717', alignItems: 'center', justifyContent: 'center',
  },
});
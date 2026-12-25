import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Place, searchPlaces } from '../lib/weather';

type Result = Place & { detail: string };

export default function PlacePicker({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (p: Place | null) => void;
}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      setMsg('');
      setBusy(false);
      return;
    }
    setBusy(true);
    const id = setTimeout(async () => {
      try {
        const r = await searchPlaces(q.trim());
        setResults(r);
        setMsg(r.length ? '' : 'No places found. Try the nearest town or city.');
      } catch {
        setMsg('Search failed. Check your connection.');
      }
      setBusy(false);
    }, 400);
    return () => clearTimeout(id);
  }, [q]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.top}>
          <Text style={styles.title}>Choose a location</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Ionicons name="close" size={26} color="#171717" />
          </Pressable>
        </View>

        <View style={styles.search}>
          <Ionicons name="search" size={18} color="#77736D" />
          <TextInput
            style={styles.input}
            placeholder="Search a city or town"
            placeholderTextColor="#89857F"
            autoFocus
            value={q}
            onChangeText={setQ}
          />
          {busy && <ActivityIndicator />}
        </View>

        <Pressable style={styles.row} onPress={() => onPick(null)}>
          <Ionicons name="locate" size={20} color="#e07b79" />
          <Text style={styles.rowText}>Use my current location</Text>
        </Pressable>

        {!!msg && <Text style={styles.msg}>{msg}</Text>}

        <FlatList
          data={results}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(r, i) => `${r.lat},${r.lon},${i}`}
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => onPick({ name: item.name, lat: item.lat, lon: item.lon })}>
              <Ionicons name="location-outline" size={20} color="#171717" />
              <View>
                <Text style={styles.rowText}>{item.name}</Text>
                <Text style={styles.detail}>{item.detail}</Text>
              </View>
            </Pressable>
          )}
        />
        <Text style={styles.note}>Tip: it finds cities and towns. For a campus, pick the nearest town.</Text>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF9F6', paddingTop: 48, paddingHorizontal: 20 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 24, fontWeight: '600', color: '#171717' },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF',
    borderRadius: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: '#E6E3DD',
  },
  input: { flex: 1, paddingVertical: 14, fontSize: 15, color: '#171717' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowText: { fontSize: 15, color: '#171717', fontWeight: '500' },
  detail: { fontSize: 12, color: '#77736D' },
  msg: { color: '#77736D', paddingVertical: 8 },
  note: { color: '#77736D', fontSize: 12, paddingVertical: 16 },
});
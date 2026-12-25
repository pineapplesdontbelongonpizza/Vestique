import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

export default function ProfileScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setEmail(data.user?.email ?? '');
      setName(data.user?.user_metadata?.full_name ?? '');
    });
  }, []);

  async function saveName() {
    if (!name.trim()) return Alert.alert('Add your name');
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ data: { full_name: name.trim() } });
    setSaving(false);
    if (error) Alert.alert('Could not save', error.message);
    else Alert.alert('Saved', 'Your name was updated.');
  }

  function confirmLogout() {
    Alert.alert('Log out?', 'You will need to log in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => supabase.auth.signOut() },
    ]);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.top}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={28} color="#171717" />
        </Pressable>
        <Text style={styles.title}>Profile</Text>
        <View style={{ width: 28 }} />
      </View>

      <View style={styles.body}>
        <View style={styles.avatar}>
          <Text style={styles.initial}>{(name || email || '?').charAt(0).toUpperCase()}</Text>
        </View>

        <Text style={styles.label}>Name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          placeholder="Your name"
          placeholderTextColor="#89857F"
        />
        <Pressable style={styles.button} onPress={saveName} disabled={saving}>
          {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>SAVE NAME</Text>}
        </Pressable>

        <Text style={[styles.label, { marginTop: 22 }]}>Email</Text>
        <Text style={styles.email}>{email}</Text>

        <Pressable style={styles.logout} onPress={confirmLogout}>
          <Ionicons name="log-out-outline" size={20} color="#e07b79" />
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF9F6' },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 20, fontWeight: '600', color: '#171717' },
  body: { padding: 20, gap: 8 },
  avatar: {
    width: 96, height: 96, borderRadius: 48, backgroundColor: '#171717',
    alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 20,
  },
  initial: { fontSize: 40, color: '#FAF9F6', fontWeight: '600' },
  label: { fontSize: 13, color: '#77736D' },
  input: {
    backgroundColor: '#FFFFFF', borderRadius: 10, padding: 15, fontSize: 15, color: '#171717',
    borderWidth: 1, borderColor: '#E6E3DD',
  },
  button: { backgroundColor: '#171717', borderRadius: 10, padding: 15, alignItems: 'center', marginTop: 6 },
  buttonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', letterSpacing: 2.5 },
  email: { fontSize: 15, color: '#171717' },
  logout: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginTop: 40, paddingVertical: 14, borderRadius: 10, borderWidth: 1.5, borderColor: '#e07b79',
  },
  logoutText: { color: '#e07b79', fontWeight: '600', fontSize: 15 },
});
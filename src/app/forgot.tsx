import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
    ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { supabase } from '../lib/supabase';
import { transition } from '../lib/transition';

export default function ForgotScreen() {
  const router = useRouter();
  const [stage, setStage] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function sendCode() {
    if (!email.trim()) return Alert.alert('Enter your email');
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    setLoading(false);
    if (error) Alert.alert('Could not send code', error.message);
    else setStage('code');
  }

  async function resetPassword() {
    if (password.length < 6) return Alert.alert('Password too short', 'Use at least 6 characters.');
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: 'recovery',
    });
    if (error) {
      setLoading(false);
      return Alert.alert('Wrong code', error.message);
    }
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updateError) Alert.alert('Could not update password', updateError.message);
    else transition.play();
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.brand}>VESTIQUE</Text>
      <Text style={styles.heading}>
        {stage === 'email' ? 'Forgot your password?' : 'Set a new password'}
      </Text>

      {stage === 'email' ? (
        <TextInput
          style={styles.input}
          placeholder="Email address"
          placeholderTextColor="#89857F"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
      ) : (
        <>
          <TextInput
            style={styles.input}
            placeholder="Code from your email"
            placeholderTextColor="#89857F"
            keyboardType="number-pad"
            value={code}
            onChangeText={setCode}
          />
          <TextInput
            style={styles.input}
            placeholder="New password (6+ characters)"
            placeholderTextColor="#89857F"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
        </>
      )}

      <Pressable
        style={styles.button}
        onPress={stage === 'email' ? sendCode : resetPassword}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.buttonText}>
            {stage === 'email' ? 'SEND CODE' : 'RESET PASSWORD'}
          </Text>
        )}
      </Pressable>

      <Pressable onPress={() => router.back()} style={{ paddingVertical: 12 }}>
        <Text style={styles.link}>Back to log in</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF9F6', justifyContent: 'center', paddingHorizontal: 27, gap: 13 },
  brand: { fontSize: 30, fontWeight: '600', color: '#171717', textAlign: 'center', letterSpacing: 6, marginBottom: 20 },
  heading: { fontSize: 26, fontWeight: '500', color: '#171717', letterSpacing: -0.6 },
  input: {
    backgroundColor: '#FFFFFF', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 16,
    fontSize: 14, color: '#171717', borderWidth: 1, borderColor: '#E6E3DD',
  },
  button: { backgroundColor: '#171717', borderRadius: 10, padding: 17, alignItems: 'center', minHeight: 54, justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', letterSpacing: 2.5 },
  link: { color: '#e07b79', textAlign: 'center', fontSize: 12 },
});
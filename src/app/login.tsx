import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { supabase } from '../lib/supabase';
import { transition } from '../lib/transition';

const AnimatedText = Animated.Text;

function EyeIcon({ open }: { open: boolean }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#77736D" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
      <Circle cx={12} cy={12} r={3} />
      {!open && <Line x1={3} y1={3} x2={21} y2={21} />}
    </Svg>
  );
}

export default function LoginScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [awaitingCode, setAwaitingCode] = useState(false);
  const [code, setCode] = useState('');

  const sparkles = useRef(
    Array.from({ length: 4 }, () => ({
      scale: new Animated.Value(0.5),
      opacity: new Animated.Value(0.25),
    }))
  ).current;

  useEffect(() => {
    const animations = sparkles.map((s, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(index * 260),
          Animated.parallel([
            Animated.timing(s.scale, { toValue: 1.2, duration: 750, easing: Easing.out(Easing.ease), useNativeDriver: true }),
            Animated.timing(s.opacity, { toValue: 1, duration: 750, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(s.scale, { toValue: 0.5, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            Animated.timing(s.opacity, { toValue: 0.25, duration: 750, useNativeDriver: true }),
          ]),
        ])
      )
    );
    animations.forEach((a) => a.start());
    return () => animations.forEach((a) => a.stop());
  }, [sparkles]);

  async function submit() {
    if (mode === 'signup' && !name.trim()) {
      Alert.alert('Add your name', 'Please enter your name.');
      return;
    }
    if (!email.trim() || password.length < 6) {
      Alert.alert('Check your details', 'Enter an email and a password of at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) Alert.alert('Login failed', error.message);
        else transition.play();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim() } },
        });
        if (error) Alert.alert('Sign up failed', error.message);
        else if (!data.session) setAwaitingCode(true);
        else transition.play();
      }
    } catch {
      Alert.alert('Something went wrong', 'Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function verifyCode() {
    if (!code.trim()) return Alert.alert('Enter the code from your email');
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: 'signup',
    });
    setLoading(false);
    if (error) Alert.alert('Wrong code', error.message);
    else transition.play();
  }

  async function resendCode() {
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
    Alert.alert(error ? 'Could not resend' : 'Code sent', error ? error.message : 'Check your email.');
  }

  if (awaitingCode) {
    return (
      <View style={styles.screen}>
        <View style={styles.content}>
          <Text style={styles.brand}>VESTIQUE</Text>
          <Text style={styles.tagline}>We emailed you a code</Text>
          <View style={styles.form}>
            <TextInput
              style={styles.input}
              placeholder="Enter the code"
              placeholderTextColor="#89857F"
              keyboardType="number-pad"
              value={code}
              onChangeText={setCode}
            />
            <Pressable style={styles.button} onPress={verifyCode} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>CONFIRM</Text>}
            </Pressable>
            <Pressable onPress={resendCode} style={styles.switchArea}>
              <Text style={styles.switch}>Resend code</Text>
            </Pressable>
            <Pressable onPress={() => setAwaitingCode(false)} style={styles.switchArea}>
              <Text style={styles.switch}>Back</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  const sparkleStyles = [styles.sparkleOne, styles.sparkleTwo, styles.sparkleThree, styles.sparkleFour];
  const sparkleChars = ['✦', '✦', '✧', '✧'];

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.logoArea}>
          <Svg width={174} height={100} viewBox="0 0 210 115">
            <Path
              d="M105 29 C105 20 116 19 116 10 C116 3 109 1 104 5 C101 7 100 11 102 14"
              fill="none" stroke="#171717" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"
            />
            <Path
              d="M105 29 C85 43 55 60 30 75 Q25 79 34 80 L176 80 Q185 79 180 75 C155 60 125 43 105 29"
              fill="none" stroke="#171717" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"
            />
          </Svg>
          {sparkles.map((s, i) => (
            <AnimatedText
              key={i}
              style={[styles.sparkle, sparkleStyles[i], { opacity: s.opacity, transform: [{ scale: s.scale }] }]}
            >
              {sparkleChars[i]}
            </AnimatedText>
          ))}
        </View>

        <Text style={styles.brand}>VESTIQUE</Text>
        <Text style={styles.tagline}>Your closet's best friend</Text>

        <View style={styles.form}>
          <Text style={styles.heading}>{mode === 'login' ? 'Welcome back.' : 'Make it yours.'}</Text>

          {mode === 'signup' && (
            <TextInput
              style={styles.input}
              placeholder="Your name"
              placeholderTextColor="#89857F"
              autoCapitalize="words"
              value={name}
              onChangeText={setName}
            />
          )}

          <TextInput
            style={styles.input}
            placeholder="Email address"
            placeholderTextColor="#89857F"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />

          <View style={styles.passwordRow}>
            <TextInput
              style={styles.passwordInput}
              placeholder="Password (6+ characters)"
              placeholderTextColor="#89857F"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              value={password}
              onChangeText={setPassword}
            />
            <Pressable
              onPress={() => setShowPassword((v) => !v)}
              hitSlop={12}
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            >
              <EyeIcon open={showPassword} />
            </Pressable>
          </View>

          {mode === 'login' && (
            <Pressable onPress={() => router.push('/forgot')} style={styles.forgotArea}>
              <Text style={styles.switch}>Forgot password?</Text>
            </Pressable>
          )}

          <Pressable
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
            onPress={submit}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>{mode === 'login' ? 'LOG IN' : 'CREATE ACCOUNT'}</Text>
            )}
          </Pressable>

          <Pressable onPress={() => setMode(mode === 'login' ? 'signup' : 'login')} style={styles.switchArea}>
            <Text style={styles.switch}>
              {mode === 'login' ? 'New to Vestique? Create an account' : 'Already have an account? Log in'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF9F6' },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 27, paddingVertical: 24 },
  logoArea: { height: 112, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  sparkle: { position: 'absolute', color: '#171717', fontWeight: '400' },
  sparkleOne: { fontSize: 24, top: 0, right: '22%' },
  sparkleTwo: { fontSize: 19, top: 25, left: '19%' },
  sparkleThree: { fontSize: 15, bottom: 10, right: '17%' },
  sparkleFour: { fontSize: 17, top: 8, left: '35%' },
  brand: { fontSize: 30, fontWeight: '600', color: '#171717', textAlign: 'center', letterSpacing: 6 },
  tagline: { fontSize: 14, color: '#77736D', textAlign: 'center', marginTop: 9, marginBottom: 36, letterSpacing: 0.5 },
  form: { gap: 13 },
  heading: { fontSize: 29, fontWeight: '500', color: '#171717', letterSpacing: -0.8 },
  input: {
    backgroundColor: '#FFFFFF', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 16,
    fontSize: 14, color: '#171717', borderWidth: 1, borderColor: '#E6E3DD',
  },
  passwordRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 10,
    paddingHorizontal: 16, borderWidth: 1, borderColor: '#E6E3DD',
  },
  passwordInput: { flex: 1, paddingVertical: 16, fontSize: 14, color: '#171717' },
  button: {
    backgroundColor: '#171717', borderRadius: 10, padding: 17, alignItems: 'center',
    justifyContent: 'center', minHeight: 54, marginTop: 5,
  },
  buttonPressed: { opacity: 0.78 },
  buttonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', letterSpacing: 2.5 },
  forgotArea: { alignSelf: 'flex-end', paddingVertical: 2 },
  switchArea: { paddingVertical: 12 },
  switch: { color: '#e07b79', textAlign: 'center', fontSize: 12 },
});
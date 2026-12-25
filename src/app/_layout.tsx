import { useEffect, useRef, useState } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import SparkleTransition from '../components/SparkleTransition';

export default function RootLayout() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const hadSessionAtStart = useRef(false);
  const introShown = useRef(false);
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    const timeout = setTimeout(() => setReady(true), 4000);

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (data.session) {
          const { error } = await supabase.auth.getUser();
          if (error && [401, 403, 404].includes((error as any).status)) {
            await supabase.auth.signOut();
            hadSessionAtStart.current = false;
            setSession(null);
            return;
          }
        }
        hadSessionAtStart.current = !!data.session;
        setSession(data.session);
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timeout);
        setReady(true);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!newSession) hadSessionAtStart.current = false;
      setSession(newSession);
    });

    return () => {
      clearTimeout(timeout);
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;

    if (!introShown.current) {
      introShown.current = true;
      router.replace('/launch');
      return;
    }

    const first = segments[0] as string | undefined;
    if (first === 'launch') return;

    const onLogin = first === 'login';
    const onForgot = first === 'forgot';
    if (!session && !onLogin && !onForgot) router.replace('/login');
    else if (session && onLogin && hadSessionAtStart.current) router.replace('/');
  }, [session, ready, segments]);

  if (!ready) return null;

  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      <SparkleTransition onCovered={() => router.replace('/')} />
    </>
  );
}
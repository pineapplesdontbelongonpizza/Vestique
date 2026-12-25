import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { transition } from '../lib/transition';

const PINK = '#e07b79';
const CREAM = '#FAF9F6';
const INK = '#171717';
const SIZE = 100;
const STAR = 'M50 0 C54 28 72 46 100 50 C72 54 54 72 50 100 C46 72 28 54 0 50 C28 46 46 28 50 0 Z';
const PARTICLES = 10;

export default function SparkleTransition({ onCovered }: { onCovered: () => void }) {
  const [visible, setVisible] = useState(false);
  const running = useRef(false);

  const scale = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const bg = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;

  const coveredRef = useRef(onCovered);
  coveredRef.current = onCovered;

  const { width, height } = useWindowDimensions();
  const full = (Math.max(width, height) / SIZE) * 2.2;
  const reach = Math.min(width, height) * 0.75;

  useEffect(() => {
    transition.setListener(() => {
      if (running.current) return;
      running.current = true;

      scale.setValue(0);
      spin.setValue(0);
      bg.setValue(0);
      fade.setValue(1);
      flash.setValue(0);
      burst.setValue(0);
      setVisible(true);

      Animated.sequence([
        // 1) Pop in with a little wobble
        Animated.parallel([
          Animated.timing(scale, { toValue: 1.4, duration: 320, easing: Easing.out(Easing.back(2.2)), useNativeDriver: true }),
          Animated.timing(spin, { toValue: 0.25, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        ]),
        // 2) Grow to fill the screen while spinning
        Animated.parallel([
          Animated.timing(scale, { toValue: full, duration: 850, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
          Animated.timing(spin, { toValue: 1.25, duration: 850, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
          Animated.timing(bg, { toValue: 1, duration: 850, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        ]),
        // 3) Squeeze in, ready to pop
        Animated.timing(scale, { toValue: full * 0.9, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]).start(() => {
        // Screen is fully covered: switch to Home underneath
        coveredRef.current();

        // 4) BOOM
        Animated.parallel([
          Animated.sequence([
            Animated.timing(flash, { toValue: 1, duration: 80, useNativeDriver: true }),
            Animated.timing(flash, { toValue: 0, duration: 260, useNativeDriver: true }),
          ]),
          Animated.timing(scale, { toValue: full * 1.5, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(burst, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.sequence([
            Animated.delay(120),
            Animated.timing(fade, { toValue: 0, duration: 420, useNativeDriver: true }),
          ]),
        ]).start(() => {
          setVisible(false);
          running.current = false;
        });
      });
    });

    return () => transition.setListener(null);
  }, [full]);

  if (!visible) return null;

  const rotate = spin.interpolate({ inputRange: [0, 1.25], outputRange: ['0deg', '450deg'] });
  const particleOpacity = burst.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] });
  const particleScale = burst.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.2, 1.2, 0.6] });

  return (
    <View style={StyleSheet.absoluteFill}>
      {/* Pink cover + growing star */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, { opacity: fade }]}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: PINK, opacity: bg }]} />
        <Animated.View style={{ transform: [{ rotate }, { scale }] }}>
          <Svg width={SIZE} height={SIZE} viewBox="0 0 100 100">
            <Path d={STAR} fill={PINK} />
          </Svg>
        </Animated.View>
      </Animated.View>

      {/* Flash on the boom */}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: CREAM, opacity: flash }]}
      />

      {/* Burst of small sparkles */}
      <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
        {Array.from({ length: PARTICLES }).map((_, i) => {
          const angle = (i / PARTICLES) * Math.PI * 2;
          const x = burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * reach] });
          const y = burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * reach] });
          return (
            <Animated.Text
              key={i}
              style={[
                styles.particle,
                {
                  color: i % 2 === 0 ? CREAM : INK,
                  fontSize: i % 3 === 0 ? 30 : 22,
                  opacity: particleOpacity,
                  transform: [{ translateX: x }, { translateY: y }, { scale: particleScale }],
                },
              ]}
            >
              {i % 2 === 0 ? '✦' : '✧'}
            </Animated.Text>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  particle: { position: 'absolute' },
});
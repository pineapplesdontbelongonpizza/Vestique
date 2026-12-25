import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Path } from 'react-native-svg';

export default function LaunchScreen() {
  const router = useRouter();
  const hanger = useRef(new Animated.Value(0)).current;
  const sparkle = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.timing(hanger, { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.delay(200),
      Animated.timing(sparkle, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.back(1.8)),
        useNativeDriver: true,
      }),
      Animated.delay(250),
    ]).start(() => router.replace('/'));
  }, []);

  const scale = sparkle.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.6] });

  return (
    <View style={styles.screen}>
      <View style={styles.logo}>
        <Animated.View style={{ opacity: hanger }}>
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
        </Animated.View>
        <Animated.Text style={[styles.sparkle, { opacity: sparkle, transform: [{ scale }] }]}>✦</Animated.Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF9F6', alignItems: 'center', justifyContent: 'center' },
  logo: { width: 174, height: 100 },
  sparkle: { position: 'absolute', top: -4, right: 14, fontSize: 22, color: '#171717' },
});
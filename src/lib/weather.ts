import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';

export type IconName = keyof typeof Ionicons.glyphMap;
export type Place = { name: string; lat: number; lon: number };
export type Weather = {
  temp: number;
  feels: number;
  code: number;
  rainChance: number;
  uv: number;
  min: number;
  max: number;
  days: { label: string; max: number; code: number }[];
};

const KEY = 'vestique-place';

export async function getSavedPlace(): Promise<Place | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function savePlace(p: Place | null) {
  try {
    if (p) await AsyncStorage.setItem(KEY, JSON.stringify(p));
    else await AsyncStorage.removeItem(KEY);
  } catch {}
}

export async function currentPlace(): Promise<Place> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status === 'granted') {
      const pos = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({}));
      let name = 'Current location';
      try {
        const [g] = await Location.reverseGeocodeAsync(pos.coords);
        name = g?.city || g?.subregion || g?.region || name;
      } catch {}
      return { name, lat: pos.coords.latitude, lon: pos.coords.longitude };
    }
  } catch {}
  return { name: 'New Delhi', lat: 28.61, lon: 77.21 };
}

export async function searchPlaces(q: string): Promise<(Place & { detail: string })[]> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
  const j = await (await fetch(url)).json();
  return (j.results ?? []).map((r: any) => ({
    name: r.name,
    detail: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

export async function fetchWeather(p: Place): Promise<Weather | null> {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}` +
      `&current=temperature_2m,apparent_temperature,weather_code` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max` +
      `&timezone=auto`;
    const j = await (await fetch(url)).json();
    if (!j.current) return null;
    return {
      temp: Math.round(j.current.temperature_2m),
      feels: Math.round(j.current.apparent_temperature),
      code: j.current.weather_code,
      rainChance: j.daily.precipitation_probability_max[0] ?? 0,
      uv: j.daily.uv_index_max[0] ?? 0,
      min: Math.round(j.daily.temperature_2m_min[0]),
      max: Math.round(j.daily.temperature_2m_max[0]),
      days: j.daily.time.map((t: string, i: number) => ({
        label: new Date(t + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' }),
        max: Math.round(j.daily.temperature_2m_max[i]),
        code: j.daily.weather_code[i],
      })),
    };
  } catch {
    return null;
  }
}

export function describe(code: number): { label: string; icon: IconName } {
  if (code === 0) return { label: 'Clear', icon: 'sunny-outline' };
  if (code <= 3) return { label: 'Partly cloudy', icon: 'partly-sunny-outline' };
  if (code <= 48) return { label: 'Foggy', icon: 'cloud-outline' };
  if (code <= 67 || (code >= 80 && code <= 82)) return { label: 'Rain', icon: 'rainy-outline' };
  if (code <= 77) return { label: 'Snow', icon: 'snow-outline' };
  return { label: 'Thunderstorm', icon: 'thunderstorm-outline' };
}

export function adviceFor(w: Weather): { icon: IconName; text: string }[] {
  const tips: { icon: IconName; text: string }[] = [];
  if (w.rainChance >= 50) {
    tips.push({ icon: 'rainy-outline', text: `Rain is likely (${w.rainChance}%). Carry an umbrella and wear closed shoes.` });
  } else if (w.rainChance >= 30) {
    tips.push({ icon: 'rainy-outline', text: `Some chance of rain (${w.rainChance}%). A small umbrella is a good idea.` });
  }
  if (w.uv >= 6) {
    tips.push({ icon: 'sunny-outline', text: 'UV is high today. Wear sunscreen and sunglasses.' });
  } else if (w.uv >= 3) {
    tips.push({ icon: 'sunny-outline', text: 'Moderate UV. Sunscreen helps if you are out for long.' });
  }
  if (w.temp < 12) {
    tips.push({ icon: 'thermometer-outline', text: `It is cold (${w.temp}°C). Wear a warm jacket.` });
  } else if (w.min < 18 || w.max - w.min >= 10) {
    tips.push({ icon: 'shirt-outline', text: `It dips to ${w.min}°C later. Carry a light sweater.` });
  }
  if (w.max >= 33) {
    tips.push({ icon: 'thermometer-outline', text: `Hot day, up to ${w.max}°C. Wear light cotton and carry water.` });
  }
  if (!tips.length) {
    tips.push({ icon: 'checkmark-circle-outline', text: 'Comfortable day. Wear what you love.' });
  }
  return tips;
}
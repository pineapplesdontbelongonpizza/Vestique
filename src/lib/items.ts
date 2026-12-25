import { supabase } from './supabase';

export const MAX_ITEMS = 150;
export const CATEGORIES = ['Tops', 'Bottoms', 'Dresses', 'Outerwear', 'Shoes', 'Accessories'];
export const WARMTH = [
  { v: 1, l: 'Light' },
  { v: 2, l: 'Medium' },
  { v: 3, l: 'Warm' },
];
export const PALETTE = [
  { name: 'Black', hex: '#1A1A1F', neutral: true },
  { name: 'White', hex: '#F2F2F2', neutral: true },
  { name: 'Grey', hex: '#8A8A90', neutral: true },
  { name: 'Beige', hex: '#C9B79C', neutral: true },
  { name: 'Navy', hex: '#1F2A5A', neutral: true },
  { name: 'Brown', hex: '#7A5230', neutral: true },
  { name: 'Red', hex: '#C0392B', neutral: false },
  { name: 'Pink', hex: '#E07B79', neutral: false },
  { name: 'Yellow', hex: '#E6B422', neutral: false },
  { name: 'Green', hex: '#5B6B3A', neutral: false },
  { name: 'Blue', hex: '#3D6FD8', neutral: false },
  { name: 'Purple', hex: '#7B4FB0', neutral: false },
];

export type Item = {
  id: string;
  name: string;
  category: string;
  color: string;
  warmth: number;
  image_path: string | null;
  wear_count: number;
  last_worn: string | null;
  created_at?: string | null;
  is_favorite?: boolean;
  url?: string;
  embedding?: number[] | null;
  ai_category?: string | null;
  ai_color?: string | null;
  ai_formality?: string | null;
  ai_warmth?: string | null;
};

// Turns database rows into Items with a temporary picture link
export async function attachUrls(rows: any[]): Promise<Item[]> {
  const paths = rows.filter((i) => i.image_path).map((i) => i.image_path as string);
  const urls: Record<string, string> = {};
  if (paths.length) {
    const { data: signed } = await supabase.storage.from('clothes').createSignedUrls(paths, 3600);
    signed?.forEach((s) => {
      if (s.path && s.signedUrl) urls[s.path] = s.signedUrl;
    });
  }
  return rows.map((i) => ({ ...i, url: i.image_path ? urls[i.image_path] : undefined })) as Item[];
}

export async function loadItems(): Promise<Item[]> {
  const { data, error } = await supabase.from('items').select('*').order('created_at', { ascending: false });
  if (error || !data) return [];
  return attachUrls(data);
}
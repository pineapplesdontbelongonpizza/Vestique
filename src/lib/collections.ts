import { Item, attachUrls } from './items';
import { supabase } from './supabase';

export type Collection = {
  id: string;
  name: string;
  created_at: string;
  count: number;
  covers: string[];
};

export function ago(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const d = Math.floor((Date.now() - t) / 86400000);
  if (d < 1) return 'today';
  if (d < 30) return `${d}d`;
  if (d < 365) return `${Math.floor(d / 30)}mo`;
  return `${Math.floor(d / 365)}y`;
}

export async function loadCollections(): Promise<Collection[]> {
  const { data: cols, error } = await supabase
    .from('collections')
    .select('*')
    .order('created_at', { ascending: false });
  if (error || !cols) return [];

  const { data: entries } = await supabase
    .from('collection_entries')
    .select('collection_id, item_id, created_at')
    .order('created_at', { ascending: false });
  const rows = entries ?? [];

  const itemIds = Array.from(new Set(rows.map((e) => e.item_id).filter((x): x is string => !!x)));
  const byId: Record<string, Item> = {};
  if (itemIds.length) {
    const { data: its } = await supabase.from('items').select('*').in('id', itemIds);
    const withUrls = await attachUrls(its ?? []);
    withUrls.forEach((i) => {
      byId[i.id] = i;
    });
  }

  return cols.map((c) => {
    const mine = rows.filter((e) => e.collection_id === c.id);
    const covers = mine
      .map((e) => (e.item_id ? byId[e.item_id]?.url : undefined))
      .filter((u): u is string => !!u)
      .slice(0, 3);
    return { id: c.id as string, name: c.name as string, created_at: c.created_at as string, count: mine.length, covers };
  });
}

export async function createCollection(name: string): Promise<string> {
  const { data, error } = await supabase.from('collections').insert({ name: name.trim() }).select('id').single();
  if (error || !data) throw error ?? new Error('Could not create the collection.');
  return data.id as string;
}

export async function deleteCollection(id: string): Promise<void> {
  const { error } = await supabase.from('collections').delete().eq('id', id);
  if (error) throw error;
}

export async function collectionIdsForItem(itemId: string): Promise<string[]> {
  const { data } = await supabase.from('collection_entries').select('collection_id').eq('item_id', itemId);
  return (data ?? []).map((r) => r.collection_id as string);
}

export async function addItemToCollection(collectionId: string, itemId: string): Promise<void> {
  const { data: existing } = await supabase
    .from('collection_entries')
    .select('id')
    .eq('collection_id', collectionId)
    .eq('item_id', itemId)
    .limit(1);
  if (existing && existing.length > 0) return;
  const { error } = await supabase.from('collection_entries').insert({ collection_id: collectionId, item_id: itemId });
  if (error) throw error;
}

export async function removeItemFromCollection(collectionId: string, itemId: string): Promise<void> {
  const { error } = await supabase
    .from('collection_entries')
    .delete()
    .eq('collection_id', collectionId)
    .eq('item_id', itemId);
  if (error) throw error;
}

export async function loadCollectionItems(collectionId: string): Promise<Item[]> {
  const { data: entries } = await supabase
    .from('collection_entries')
    .select('item_id, created_at')
    .eq('collection_id', collectionId)
    .order('created_at', { ascending: false });
  const ids = (entries ?? []).map((e) => e.item_id).filter((x): x is string => !!x);
  if (ids.length === 0) return [];
  const { data: its } = await supabase.from('items').select('*').in('id', ids);
  const withUrls = await attachUrls(its ?? []);
  const byId: Record<string, Item> = {};
  withUrls.forEach((i) => {
    byId[i.id] = i;
  });
  return ids.map((id) => byId[id]).filter((i): i is Item => !!i);
}
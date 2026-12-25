import { Item, PALETTE } from './items';
import { Weather } from './weather';

const isNeutral = (hex: string) => PALETTE.find((p) => p.hex === hex)?.neutral ?? true;

function wearGap(i: Item) {
  if (!i.last_worn) return 3;
  const days = (Date.now() - new Date(i.last_worn + 'T00:00:00').getTime()) / 86400000;
  return Math.min(days / 7, 3);
}

function warmthFit(i: Item, temp: number) {
  const want = temp < 15 ? 3 : temp < 24 ? 2 : 1;
  return -Math.abs(i.warmth - want);
}

export function suggestOutfit(items: Item[], w: Weather | null, skip: string[] = []): Item[] {
  const temp = w?.temp ?? 25;
  const rainy = !!w && w.rainChance > 50;
  const cats = ['Tops', 'Bottoms', 'Shoes'];
  if (temp < 18 || rainy) cats.push('Outerwear');

  const pick: Item[] = [];
  for (const cat of cats) {
    let pool = items.filter((i) => i.category === cat && !skip.includes(i.id));
    if (!pool.length) pool = items.filter((i) => i.category === cat);
    if (!pool.length) continue;
    const brightUsed = pick.filter((p) => !isNeutral(p.color)).length;
    const best = pool
      .map((i) => ({
        i,
        s:
          wearGap(i) +
          warmthFit(i, temp) * 1.5 +
          (isNeutral(i.color) || brightUsed === 0 ? 1 : -2) +
          Math.random(),
      }))
      .sort((a, b) => b.s - a.s)[0];
    pick.push(best.i);
  }
  return pick;
}

export function explain(pick: Item[], w: Weather | null): string {
  if (!pick.length) return '';
  const bits: string[] = [];
  if (w) bits.push(`${w.temp}°C${w.rainChance > 50 ? ' with rain likely' : ''}`);
  const bright = pick.filter((p) => !isNeutral(p.color));
  bits.push(bright.length ? 'one bright piece against neutrals' : 'a calm, neutral palette');
  const fresh = pick.find((p) => !p.last_worn);
  if (fresh) bits.push(`${fresh.name} hasn't been worn yet`);
  return 'Chosen for ' + bits.join(', ') + '.';
}
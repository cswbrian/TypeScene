export type City = { key: string; name: string; en: string; label: string; aliases?: string[] };

export function matchCity(input: string, list: City[]) {
  const q = input.trim();
  if (!q) return;
  const lower = q.toLowerCase();
  const hits = list.filter(
    c =>
      c.key === q ||
      c.label === q ||
      c.name === q ||
      c.en.toLowerCase() === lower ||
      c.aliases?.some(a => a.toLowerCase() === lower),
  );
  return hits.length === 1 ? hits[0] : undefined;
}

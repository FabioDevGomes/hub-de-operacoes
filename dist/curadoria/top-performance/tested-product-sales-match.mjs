// Compare normalized product names, preferring complete matches.
export function normalizeProductName(value) {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

// Keep aliases of the same product together, while treating different products
// sharing either name as ambiguous.
export function indexTestedProductSales(products) {
  const index = new Map();
  for (const product of Array.isArray(products) ? products : []) {
    const keys = new Set([product.key, product.label].map(normalizeProductName).filter(Boolean));
    for (const key of keys) {
      const matches = index.get(key) || [];
      matches.push(product);
      index.set(key, matches);
    }
  }
  return index;
}

export function matchTestedProductSales(offerName, products) {
  const key = normalizeProductName(offerName);
  if (!key || !(Array.isArray(products) || products instanceof Map)) return { status: 'unavailable', sales: null };
  const index = products instanceof Map ? products : indexTestedProductSales(products);
  let matches = index.get(key) || [];
  let approximate = false;
  if (!matches.length) {
    const candidates = new Set();
    for (const [name, entries] of index) {
      const shorter = name.length < key.length ? name : key;
      const longer = name.length < key.length ? key : name;
      if (shorter.length >= 6 && longer.startsWith(shorter + ' ')) entries.forEach(product => candidates.add(product));
    }
    matches = [...candidates];
    approximate = matches.length > 0;
  }
  if (matches.length > 1) return { status: 'ambiguous', sales: null };
  if (!matches.length) return { status: 'unmatched', sales: null };
  const value = matches[0].salesCount;
  if (value == null || value === '' || !Number.isFinite(Number(value)) || Number(value) < 0) return { status: 'unavailable', sales: null };
  return approximate ? { status: 'matched', sales: Number(value), approximate: true, productName: matches[0].label || matches[0].key } : { status: 'matched', sales: Number(value) };
}

/** Kdy naposled která hláška zazněla nebo které gesto hráč udělal; pořadí je společné pro všechny příležitosti. */
const used = new Map<unknown, number>();
let count = 0;

/** Zaznamená, že hláška opravdu zazněla nebo ji hráč naznačil gestem, nebo že gesto opravdu udělal. */
export function use<T>(item: T): T {
  used.set(item, ++count);
  return item;
}

/** Náhodně vybere z té třetiny možností, které nebyly nejdéle; dvě nebo tři se tak vystřídají všechny, než se některá zopakuje. */
export function pick<T>(options: T[]): T {
  const order = options.map((item) => ({ item, at: used.get(item) ?? 0, tie: Math.random() })).sort((a, b) => a.at - b.at || a.tie - b.tie);
  return order[Math.floor(Math.random() * Math.ceil(order.length / 3))].item;
}

/** Náhodná čísla 0–1 rozložená rovnoměrně i v krátkém úseku, takže se stejný výsledek neopakuje mnohokrát za sebou. */
export function evenly(): () => number {
  let at = Math.random();
  return () => (at = (at + 0.618034) % 1);
}

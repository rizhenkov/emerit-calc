import { KEYS, YEARLY_AMOUNT } from './portfolio.js'

// Валютная экспозиция по самим компаниям и металлу, а не по валюте котировки ETF:
// IWDA торгуется в евро, но ~70% его компаний — американские. Остальной мир приближён евро.
export const FX_EXPOSURE = {
  edo: {},
  world: { USD: 0.7, EUR: 0.3 },
  sp500: { USD: 1 },
  gold: { USD: 1 },
  europe: { EUR: 1 },
  poland: {},
}

/**
 * Мгновенные шоки. local — изменение цены в валюте самих активов, fx — изменение курса валюты к злотому.
 * Итог в злотых: (1 + local) × (1 + курсовой эффект) − 1.
 */
export const SHOCKS = [
  {
    key: 'pln',
    title: 'Злотый крепнет',
    story:
      'Доллар и евро дешевеют к злотому на 20% (злотый крепнет на 25%), рынки в своих валютах стоят на месте. В 2001–2008 доллар к злотому подешевел почти вдвое.',
    fx: { USD: -0.2, EUR: -0.2 },
    local: {},
  },
  {
    key: 'gold',
    title: 'Золото −40%',
    story:
      'Золото падает на 40% в долларах, всё остальное без изменений. Так было в 2012–2015, а после пика 1980 года — ещё глубже, и цена возвращалась 27 лет.',
    fx: {},
    local: { gold: -0.4 },
  },
  {
    key: 'global',
    title: 'Глобальный обвал, злотый слабеет',
    story:
      'Как в 2008: акции −50% в своих валютах (польские −60%), инвесторы бегут в доллар и евро, они дорожают к злотому на 30%. Золото на месте. Здесь злотый работает подушкой.',
    fx: { USD: 0.3, EUR: 0.3 },
    local: { world: -0.5, sp500: -0.5, europe: -0.5, poland: -0.6 },
  },
  {
    key: 'usa',
    title: 'Кризис из США',
    story:
      'Весна 2025 года, только вдвое сильнее: акции США −20%, акции мира −15%, европейские −10%, доллар −15% к злотому, золото +15%. Подушки нет: доллар падает вместе с акциями.',
    fx: { USD: -0.15 },
    local: { sp500: -0.2, world: -0.15, europe: -0.1, gold: 0.15 },
  },
  {
    key: 'combo',
    title: 'Доллар и золото падают вместе',
    story:
      'Худший случай для упора на акции США и золото: доллар −20% к злотому, золото −40%, акции США −30%, акции мира −25%. Маловероятно разом, но каждое из этого уже случалось.',
    fx: { USD: -0.2, EUR: -0.1 },
    local: { gold: -0.4, sp500: -0.3, world: -0.25, europe: -0.15, poland: -0.1 },
  },
]

// Изменение цены актива в злотых при шоке
export function assetShock(shock, key) {
  const fx = Object.entries(FX_EXPOSURE[key]).reduce((s, [cur, share]) => s + share * (shock.fx[cur] || 0), 0)
  return (1 + (shock.local[key] || 0)) * (1 + fx) - 1
}

// Применить шок к текущему составу портфеля (стоимость частей в последнем месяце симуляции)
export function applyShock(sim, shock) {
  const last = sim.total.length - 1
  const before = sim.total[last]
  const after = KEYS.reduce((s, k) => s + sim.values[k][last] * (1 + assetShock(shock, k)), 0)
  return { before, after, change: after / before - 1, loss: after - before }
}

// «Потерянное десятилетие»: 10 лет вперёд акции и золото в злотых стоят на месте,
// EDO приносит инфляцию + маржу. Взносы продолжаются по целевым долям, без продаж.
export const LOST_DECADE = { years: 10, inflation: 0.03, edoMargin: 0.02 }

export function lostDecade(sim, { years, inflation, edoMargin } = LOST_DECADE) {
  const last = sim.total.length - 1
  const edoRate = inflation + edoMargin
  let edo = sim.values.edo[last]
  let market = sim.total[last] - edo
  const start = sim.total[last]
  // Взносы продолжаются в том же размере, что и раньше
  const yearly = sim.yearlyAmount ?? YEARLY_AMOUNT
  for (let y = 0; y < years; y++) {
    edo += yearly * sim.weights.edo
    market += yearly * (1 - sim.weights.edo)
    edo *= 1 + edoRate
  }
  const final = edo + market
  const added = yearly * years
  const deflator = (1 + inflation) ** years
  return {
    start,
    added,
    final,
    real: final / deflator, // в сегодняшних злотых
    realChange: final / deflator / (start + added) - 1, // против «положил бы и ничего не потерял»
  }
}

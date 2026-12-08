import { MARKET } from '../data/market.js'
import { MARKET_EXTRA } from '../data/market-extra.js'
import { edoRate, edoEarlyFee, cpiNov, EDO_SERIES } from '../data/edo.js'

export const START_AMOUNT = 25000
export const YEARLY_AMOUNT = 25000

export const ASSETS = [
  // name — короткое человеческое название (графики, ползунки, таблицы); label — в легенде;
  // tech — индекс, фонд и как считается цена: только в подсказках и в «Откуда данные»
  { key: 'edo', name: 'EDO', label: 'Гособлигации Польши (EDO)', tech: 'Obligacje skarbowe EDO: 10-летние, 1-й год фиксированная ставка, дальше инфляция + маржа', weight: 0.4, color: 'var(--series-1)' },
  { key: 'world', name: 'Акции мира', label: 'Акции мира', tech: 'Индекс MSCI World — фонд iShares Core MSCI World (IWDA), цена в EUR × курс EUR/PLN', weight: 0.25, color: 'var(--series-2)' },
  { key: 'sp500', name: 'S&P 500', label: 'Акции США (S&P 500)', tech: 'Индекс S&P 500 — фонд iShares Core S&P 500 (CSPX), цена в USD × курс USD/PLN', weight: 0.25, color: 'var(--series-3)' },
  { key: 'gold', name: 'Золото', label: 'Золото', tech: 'Цена золота на бирже COMEX в USD × курс USD/PLN, без защиты от курса', weight: 0.1, color: 'var(--series-4)' },
  { key: 'europe', name: 'Акции Европы', label: 'Акции Европы', tech: 'Индекс MSCI Europe — фонд iShares Core MSCI Europe (IMAE), цена в EUR × курс EUR/PLN', weight: 0, color: 'var(--series-5)' },
  { key: 'poland', name: 'Акции Польши', label: 'Акции Польши (WIG20)', tech: 'Индекс WIG20 — фонд Beta ETF WIG20TR (до 2019 — индекс MSCI Poland), в PLN', weight: 0, color: 'var(--series-6)' },
]

if (MARKET_EXTRA.months.length !== MARKET.months.length || MARKET_EXTRA.months.some((m, i) => m !== MARKET.months[i])) {
  throw new Error('market-extra.js и market.js не совпадают по месяцам')
}

const M = MARKET.months
const N = M.length
const yearOf = (i) => Number(M[i].slice(0, 4))
const monthOf = (i) => Number(M[i].slice(5, 7))

// Цены в PLN (покупка по закрытию месяца)
export const PRICES_PLN = {
  world: MARKET.msciWorldEur.map((p, i) => p * MARKET.eurPln[i]),
  sp500: MARKET.sp500Usd.map((p, i) => p * MARKET.usdPln[i]),
  gold: MARKET.goldUsd.map((p, i) => p * MARKET.usdPln[i]),
  europe: MARKET_EXTRA.msciEuropeEur.map((p, i) => p * MARKET.eurPln[i]),
  poland: MARKET_EXTRA.polandPln,
}
// Цены в «родной» валюте — чтобы показать валютный эффект
export const PRICES_LOCAL = {
  world: MARKET.msciWorldEur,
  sp500: MARKET.sp500Usd,
  gold: MARKET.goldUsd,
  europe: MARKET_EXTRA.msciEuropeEur,
  poland: MARKET_EXTRA.polandPln,
}
// Валюта котировки базового ряда (для подписи «в EUR / в USD»); PLN — валютного эффекта нет
export const LOCAL_CURRENCY = { world: 'EUR', sp500: 'USD', gold: 'USD', europe: 'EUR', poland: 'PLN' }

// Взнос делается по закрытию декабря → это «январская» покупка следующего года.
export const CONTRIBUTION_IDX = M.map((m, i) => (monthOf(i) === 12 ? i : -1)).filter((i) => i >= 0)
export const MAX_YEARS = CONTRIBUTION_IDX.length
export const DEFAULT_YEARS = 15
export const startYearOf = (years = DEFAULT_YEARS) => {
  const y = Math.min(MAX_YEARS, Math.max(1, Math.round(years)))
  return yearOf(CONTRIBUTION_IDX[MAX_YEARS - y]) + 1
}

/**
 * Значение транша EDO в каждом месяце.
 * Внутри года проценты начисляются линейно (простые проценты от капитализированной суммы),
 * в годовщину — капитализируются. Через 10 лет транш «перекатывается» в новую январскую серию.
 */
export function edoTranche(buyIdx, amount, { taxRate = 0 } = {}) {
  const values = new Array(N).fill(0)
  const nominal = new Array(N).fill(0) // номинал облигаций в текущей серии (для расчёта комиссии)
  const series = new Array(N).fill(0) // год текущей серии
  const period = new Array(N).fill(0) // номер процентного периода (0..9)
  const taxPaid = new Array(N).fill(0) // налог, удержанный при погашении (вне IKE/IKZE/OKI)
  let base = amount
  let seriesYear = yearOf(buyIdx) + 1 // покупка в январе
  let seriesStart = buyIdx
  let nom = amount
  for (let i = buyIdx; i < N; i++) {
    let elapsed = i - seriesStart
    if (elapsed === 120) {
      // погашение (капитализация 10-го года) и реинвестиция в новую серию того же января
      base *= 1 + edoRate(seriesYear, 9)
      if (taxRate > 0) {
        taxPaid[i] = (base - nom) * taxRate
        base -= taxPaid[i]
      }
      nom = base
      seriesYear = yearOf(i) + 1
      seriesStart = i
      elapsed = 0
    }
    const k = Math.floor(elapsed / 12)
    const inYear = elapsed % 12
    if (inYear === 0 && k > 0) base *= 1 + edoRate(seriesYear, k - 1)
    values[i] = base * (1 + edoRate(seriesYear, k) * (inYear / 12))
    nominal[i] = nom
    series[i] = seriesYear
    period[i] = k
  }
  return { values, nominal, series, period, taxPaid }
}

export const edoTrancheValues = (buyIdx, amount) => edoTranche(buyIdx, amount).values

export const MODES = [
  {
    key: 'none',
    label: 'На входе',
    short: 'Взнос делится по целевым долям',
    text: 'Каждый взнос делится строго по целевым весам, ничего не продаётся. Доли со временем «уплывают» в сторону того, что росло быстрее.',
  },
  {
    key: 'contrib',
    label: 'Без продаж',
    short: 'Взнос докупает отстающее',
    text: 'Ничего не продаётся, но каждый январский взнос идёт в первую очередь в те части, которые ниже цели. Доли подтягиваются к цели настолько, насколько хватает взноса.',
  },
  {
    key: 'full',
    label: 'Полная',
    short: 'Раз в год точно к целевым долям',
    text: 'Каждый январь портфель возвращается точно к целевым долям: лишнее продаётся, недостающее докупается. EDO выкупаются досрочно с комиссией (2–3 zł с облигации), продаются серии с самой низкой маржой.',
  },
]

export const DEFAULT_WEIGHTS = { edo: 0.4, world: 0.25, sp500: 0.25, gold: 0.1, europe: 0, poland: 0 }
/** «40/25/25/10» — доли EDO / MSCI World / S&P 500 / золото; Европа и Польша дописываются, только если есть */
export const weightsLabel = (w) => {
  const p = (k) => Math.round((w[k] || 0) * 100)
  const base = ['edo', 'world', 'sp500', 'gold'].map(p).join('/')
  const extra = [
    ['europe', 'Европа'],
    ['poland', 'Польша'],
  ]
    .filter(([k]) => p(k) > 0)
    .map(([k, n]) => ` + ${n} ${p(k)}`)
    .join('')
  return base + extra
}
export const MARKET_KEYS = ['world', 'sp500', 'gold', 'europe', 'poland']
export const KEYS = ['edo', ...MARKET_KEYS]

/**
 * Симуляция портфеля.
 * mode: 'none' — взнос по весам; 'contrib' — взнос в отстающие части; 'full' — ежегодно точно к весам с продажами.
 * Ребалансировка делается раз в год, в момент январского взноса.
 * startYears — сколько последних январских взносов делалось (1–25). По умолчанию 15 (2012–2026).
 * start — первый взнос, yearly — каждый следующий январский.
 */
export function simulate(
  weights = DEFAULT_WEIGHTS,
  mode = 'none',
  { startYears = DEFAULT_YEARS, start = START_AMOUNT, yearly = YEARLY_AMOUNT } = {},
) {
  const years = Math.min(MAX_YEARS, Math.max(1, Math.round(startYears)))
  const offset = CONTRIBUTION_IDX[MAX_YEARS - years]
  const len = N - offset
  // Первый взнос — начальная сумма, дальше каждый январь — годовой взнос
  const contrib = (i) => (i < offset || !CONTRIBUTION_IDX.includes(i) ? 0 : i === offset ? start : yearly)
  const w = { ...Object.fromEntries(KEYS.map((k) => [k, 0])), ...weights }
  const values = Object.fromEntries(KEYS.map((k) => [k, []]))
  const flows = Object.fromEntries(KEYS.map((k) => [k, new Array(len).fill(0)]))
  const fees = new Array(len).fill(0)
  const sold = new Array(len).fill(0)
  const units = Object.fromEntries(MARKET_KEYS.map((k) => [k, 0]))
  const tranches = [] // { buyIdx, amount, unit (транш на 1 zł), scale }
  const contributed = []
  let cum = 0

  const edoValue = (i) => tranches.reduce((s, t) => s + t.unit.values[i] * t.scale, 0)
  const valueAt = (k, i) => (k === 'edo' ? edoValue(i) : units[k] * PRICES_PLN[k][i])

  // Досрочный выкуп EDO на сумму gross: сначала серии с самой низкой маржой, затем самые новые.
  function sellEdo(i, gross) {
    let left = gross
    let fee = 0
    const order = tranches
      .filter((t) => t.scale > 0)
      .sort((a, b) => EDO_SERIES[a.unit.series[i]].margin - EDO_SERIES[b.unit.series[i]].margin || b.buyIdx - a.buyIdx)
    for (const t of order) {
      if (left <= 0.005) break
      const v = t.unit.values[i] * t.scale
      const x = Math.min(v, left)
      const share = x / v
      const bonds = (t.unit.nominal[i] * t.scale) / 100
      const perBond = v / bonds
      fee += bonds * share * Math.min(edoEarlyFee(t.unit.series[i]), Math.max(perBond - 100, 0))
      t.scale *= 1 - share
      left -= x
    }
    return fee
  }

  for (let i = offset; i < N; i++) {
    const idx = i - offset
    const c = contrib(i)
    if (c > 0) {
      cum += c
      const V = Object.fromEntries(KEYS.map((k) => [k, valueAt(k, i)]))
      const total = KEYS.reduce((s, k) => s + V[k], 0) + c
      const buy = Object.fromEntries(KEYS.map((k) => [k, 0]))
      const sell = Object.fromEntries(KEYS.map((k) => [k, 0]))
      let fee = 0

      if (mode === 'none' || total === c) {
        for (const k of KEYS) buy[k] = c * w[k]
      } else if (mode === 'contrib') {
        // Сумма недостач = взнос + перевес остальных частей, т.е. всегда ≥ c.
        // Взнос делится пропорционально недостачам; если перевеса нет, это ровно доведение до цели.
        const deficit = Object.fromEntries(KEYS.map((k) => [k, Math.max(total * w[k] - V[k], 0)]))
        const sumD = KEYS.reduce((s, k) => s + deficit[k], 0)
        for (const k of KEYS) buy[k] = (c * deficit[k]) / sumD
      } else if (mode === 'full') {
        const diff = Object.fromEntries(KEYS.map((k) => [k, total * w[k] - V[k]]))
        for (const k of KEYS) if (diff[k] < 0) sell[k] = -diff[k]
        if (sell.edo > 0) fee = sellEdo(i, sell.edo)
        const cash = c + KEYS.reduce((s, k) => s + sell[k], 0) - fee
        const need = KEYS.reduce((s, k) => s + Math.max(diff[k], 0), 0)
        for (const k of KEYS) if (diff[k] > 0) buy[k] = (diff[k] * cash) / need
      }

      for (const k of MARKET_KEYS) units[k] += (buy[k] - sell[k]) / PRICES_PLN[k][i]
      if (buy.edo > 0.005) tranches.push({ buyIdx: i, amount: buy.edo, unit: edoTranche(i, 1), scale: buy.edo })
      for (const k of KEYS) flows[k][idx] = buy[k] - sell[k]
      fees[idx] = fee
      sold[idx] = KEYS.reduce((s, k) => s + sell[k], 0)
    }
    for (const k of KEYS) values[k][idx] = valueAt(k, i)
    contributed.push(cum)
  }
  const months = M.slice(offset)
  const total = months.map((_, idx) => KEYS.reduce((s, k) => s + values[k][idx], 0))

  // Доходность, взвешенная по времени (TWR) — без влияния взносов и перекладываний.
  // values[idx] уже содержит сделки месяца, поэтому вычитаем потоки перед делением; комиссия — это убыток.
  const twr = [1]
  // Для рыночной части, которой (пока) нет в портфеле, берём доходность самой цены — чтобы актив можно было сравнивать
  const sleeveTwr = Object.fromEntries(KEYS.map((k) => [k, [1]]))
  for (let i = offset + 1; i < N; i++) {
    const idx = i - offset
    twr.push(total[idx - 1] > 0 ? twr[idx - 1] * ((total[idx] - contrib(i)) / total[idx - 1]) : 1)
    for (const k of KEYS) {
      const prev = values[k][idx - 1]
      const r = prev > 0 ? (values[k][idx] - flows[k][idx]) / prev : k === 'edo' ? 1 : PRICES_PLN[k][i] / PRICES_PLN[k][i - 1]
      sleeveTwr[k].push(sleeveTwr[k][idx - 1] * r)
    }
  }
  return {
    mode,
    years,
    startAmount: start,
    yearlyAmount: yearly,
    weights: w,
    months,
    values,
    total,
    contributed,
    twr,
    sleeveTwr,
    flows,
    fees,
    sold,
    totalFees: fees.reduce((s, x) => s + x, 0),
    totalSold: sold.reduce((s, x) => s + x, 0),
    tranches,
  }
}

// Индекс CPI (ноябрь к ноябрю) — для «вклады в сегодняшних злотых»
/** Параметры взносов из готового расчёта — чтобы посчитать другие доли с теми же взносами и горизонтом */
export const contribOf = (sim) => ({ startYears: sim.years, start: sim.startAmount, yearly: sim.yearlyAmount })

export function inflationAdjustedContributions(startYears = DEFAULT_YEARS, start = START_AMOUNT, yearly = YEARLY_AMOUNT) {
  const years = Math.min(MAX_YEARS, Math.max(1, Math.round(startYears)))
  const offset = CONTRIBUTION_IDX[MAX_YEARS - years]
  // стоимость каждого взноса, проиндексированная инфляцией до текущего месяца
  const out = []
  for (let i = offset; i < N; i++) {
    let sum = 0
    for (const ci of CONTRIBUTION_IDX) {
      if (ci < offset || ci > i) continue
      const amount = ci === offset ? start : yearly
      let f = 1
      // целые годы инфляции + линейная доля текущего года
      const months = i - ci
      const fullYears = Math.floor(months / 12)
      const startYear = yearOf(ci) + 1
      for (let y = 0; y < fullYears; y++) f *= 1 + cpiNov(startYear + y) / 100
      const rest = months % 12
      if (rest > 0) f *= 1 + (cpiNov(startYear + fullYears) / 100) * (rest / 12)
      sum += amount * f
    }
    out.push(sum)
  }
  return out
}

// XIRR (денежно-взвешенная доходность)
export function xirr(flows) {
  // flows: [{t: годы от начала, v: сумма}] — вложения отрицательные
  const f = (r) => flows.reduce((s, x) => s + x.v / Math.pow(1 + r, x.t), 0)
  let lo = -0.9, hi = 1
  for (let it = 0; it < 200; it++) {
    const mid = (lo + hi) / 2
    if (f(mid) > 0) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

export function portfolioXirr(sim) {
  const len = sim.months.length
  const offset = N - len
  const startAmt = sim.startAmount ?? START_AMOUNT
  const yearlyAmt = sim.yearlyAmount ?? YEARLY_AMOUNT
  const flows = CONTRIBUTION_IDX.filter((i) => i >= offset).map((i) => ({
    t: (i - offset) / 12,
    v: -(i === offset ? startAmt : yearlyAmt),
  }))
  flows.push({ t: (len - 1) / 12, v: sim.total[len - 1] })
  return xirr(flows)
}

export function drawdownSeries(index) {
  let peak = -Infinity
  return index.map((v) => {
    peak = Math.max(peak, v)
    return v / peak - 1
  })
}

export function maxDrawdown(index) {
  const dd = drawdownSeries(index)
  let min = 0, at = 0
  dd.forEach((d, i) => { if (d < min) { min = d; at = i } })
  let peakAt = at
  while (peakAt > 0 && dd[peakAt] < 0) peakAt--
  return { value: min, at, peakAt }
}

// Годовые доходности (декабрь → декабрь); последний год — с начала года.
export function calendarReturns(index) {
  const offset = N - index.length
  const res = []
  for (const ci of CONTRIBUTION_IDX) {
    if (ci < offset) continue
    const end = Math.min(ci + 12, N - 1)
    if (end <= ci) continue
    res.push({ year: yearOf(ci) + 1, ytd: ci + 12 > N - 1, r: index[end - offset] / index[ci - offset] - 1 })
  }
  return res
}

export const periodReturn = (series, a, b) => series[b] / series[a] - 1
export const idxOf = (ym) => M.indexOf(ym)

// Корреляция месячных доходностей
export function correlation(a, b) {
  const ra = a.slice(1).map((v, i) => v / a[i] - 1)
  const rb = b.slice(1).map((v, i) => v / b[i] - 1)
  const n = ra.length
  const ma = ra.reduce((s, x) => s + x, 0) / n
  const mb = rb.reduce((s, x) => s + x, 0) / n
  let cov = 0, va = 0, vb = 0
  for (let i = 0; i < n; i++) {
    cov += (ra[i] - ma) * (rb[i] - mb)
    va += (ra[i] - ma) ** 2
    vb += (rb[i] - mb) ** 2
  }
  return cov / Math.sqrt(va * vb)
}

export function annualVolatility(index) {
  const r = index.slice(1).map((v, i) => v / index[i] - 1)
  const m = r.reduce((s, x) => s + x, 0) / r.length
  const v = r.reduce((s, x) => s + (x - m) ** 2, 0) / (r.length - 1)
  return Math.sqrt(v * 12)
}

// «Лестница» EDO: каждый январский транш, в какую серию он сейчас вложен и под какую ставку.
export function edoLadder(sim) {
  const last = N - 1
  return sim.tranches.map((t) => {
    const seriesYear = t.unit.series[last]
    const k = t.unit.period[last]
    return {
      bought: yearOf(t.buyIdx) + 1,
      seriesYear,
      rolled: seriesYear !== yearOf(t.buyIdx) + 1,
      period: k + 1,
      rate: edoRate(seriesYear, k),
      amount: t.amount,
      value: t.unit.values[last] * t.scale,
      soldShare: 1 - t.scale / t.amount,
    }
  })
}

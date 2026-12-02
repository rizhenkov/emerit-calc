import { MARKET } from '../data/market.js'
import { CPI_NOV } from '../data/edo.js'
import { LIMITS_2027, TARIFF, skalaTax } from '../data/accounts.js'
import { PRICES_PLN, MARKET_KEYS } from './portfolio.js'

/*
 * Пенсия начинается «сегодня» (последний месяц данных). Будущего в данных нет, поэтому
 * каждый будущий год — случайно выбранный реальный год 2002–2025 целиком (бутстрэп по годам):
 * его доходности всех активов в злотых и его инфляция. Так сохраняются связи между активами,
 * курсом и инфляцией внутри года. Подход как в исторических пенсионных калькуляторах
 * (FIRECalc, cFIREsim, исследование «правила 4%»), только на коротком окне данных.
 */

export const MAX_AGE = 100
export const PATHS = 1000
export const EDO_MARGIN = 0.015 // средняя маржа январских серий 2012–2026 ≈ 1,6%; берём чуть осторожнее
export const EQUITY = ['world', 'sp500', 'europe', 'poland']

// Возраст и условия IKE/IKZE (ustawa o IKE i IKZE)
export const RULES = {
  ikeAge: 60, // без налога с 60 (или с 55 при праве на пенсию)
  ikeAgeEarly: 55,
  ikzeAge: 65, // 10% ryczałt с 65
  minYears: 5, // взносы минимум в 5 календарных годах
}

// Реальные годы, из которых собирается будущее (2002–2025)
const decIdx = (y) => MARKET.months.indexOf(`${y}-12`)
export const ALL_HIST_YEARS = []
for (let y = 2002; y <= 2025; y++) {
  const a = decIdx(y - 1)
  const b = decIdx(y)
  const r = Object.fromEntries(MARKET_KEYS.map((k) => [k, PRICES_PLN[k][b] / PRICES_PLN[k][a] - 1]))
  // EDO: инфляция прошлого ноября (отрицательная = 0) + маржа — так считается ставка следующего года
  r.edo = Math.max(CPI_NOV[y - 1], 0) / 100 + EDO_MARGIN
  ALL_HIST_YEARS.push({ year: y, r, cpi: CPI_NOV[y] / 100 })
}
// Будущее всегда собирается из всех лет — независимо от того, сколько лет человек копил:
// срок накоплений влияет на капитал, но не на то, каким будет рынок дальше.
export const HIST_YEARS = ALL_HIST_YEARS

// Детерминированный генератор — чтобы цифры не прыгали при каждом пересчёте
function mulberry32(seed) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const SEQ_LEN = MAX_AGE - 30
const rand = mulberry32(20260)
const SEQ_U = Array.from({ length: PATHS }, () => Float64Array.from({ length: SEQ_LEN }, () => rand()))

// Где лежат деньги: доли капитала и взносов по счетам
export const WRAPPERS = [
  { key: 'ike', label: 'IKE' },
  { key: 'ikze', label: 'IKZE + IKE' },
  { key: 'taxable', label: 'Обычный счёт' },
]
/**
 * Как взносы раскладываются по счетам с учётом годовых лимитов (лимиты 2027 года, IKZE — для JDG).
 * Что не влезло в IKE/IKZE — на обычный счёт. Возвращает суммы взносов по счетам.
 */
export function splitContributions(wrapper, start, yearly, years) {
  const out = { ikze: 0, ike: 0, taxable: 0 }
  for (let y = 0; y < years; y++) {
    let c = y === 0 ? start : yearly
    if (wrapper === 'taxable') {
      out.taxable += c
      continue
    }
    if (wrapper === 'ikze') {
      const x = Math.min(c, LIMITS_2027.ikzeSelfEmployed)
      out.ikze += x
      c -= x
    }
    const x = Math.min(c, LIMITS_2027.ike)
    out.ike += x
    out.taxable += c - x
  }
  return out
}

// Доли стоимости по счетам принимаем равными долям взносов (во всех счетах одни и те же доли активов)
function legsOf(split) {
  const total = split.ike + split.ikze + split.taxable
  return ['ikze', 'ike', 'taxable'].filter((k) => split[k] > 0).map((k) => ({ type: k, share: split[k] / total }))
}

/**
 * Сколько снять «брутто» со счёта, чтобы получить net на руки в этом году.
 * profit — доля прибыли в стоимости счёта; other — прочий облагаемый доход года (пенсия ZUS).
 */
function grossFor(type, net, age, profit, other, rulesOk) {
  if (net <= 0) return 0
  const belka = (n) => n / (1 - TARIFF.belka * profit)
  if (type === 'taxable') return belka(net)
  if (type === 'ike') return rulesOk && age >= RULES.ikeAge ? net : belka(net) // до 60 — zwrot: 19% с прибыли
  // IKZE
  if (rulesOk && age >= RULES.ikzeAge) return net / (1 - TARIFF.ikzeExit)
  // zwrot до 65: вся сумма — доход по шкале PIT вместе с прочими доходами года
  const base = skalaTax(other)
  let lo = net
  let hi = net / (1 - 0.32) + 1
  for (let i = 0; i < 40; i++) {
    const g = (lo + hi) / 2
    if (g - (skalaTax(other + g) - base) < net) lo = g
    else hi = g
  }
  return hi
}

/**
 * Прогон всех сценариев.
 *  p: { capital, basis, split, weights, monthly, age, targetAge, haircut, zus, zusAge, savedYears }
 *  split — взносы по счетам из splitContributions
 *  detail: собирать ли перцентили стоимости по годам и налоги (для графика)
 */
export function runRetirement(p, { detail = false } = {}) {
  const horizon = MAX_AGE - p.age
  const rulesOk = p.savedYears >= RULES.minYears
  const hist = HIST_YEARS
  // Годовая доходность портфеля при ежегодной ребалансировке к целевым долям
  const yearR = hist.map((h) =>
    Object.entries(p.weights).reduce((s, [k, w]) => s + w * (h.r[k] + (EQUITY.includes(k) ? -p.haircut : 0)), 0),
  )
  const legTpl = legsOf(p.split)
  const lasted = new Float64Array(PATHS)
  const real = detail ? Array.from({ length: horizon + 1 }, () => new Float64Array(PATHS)) : null
  let taxEarly = 0 // налоги до 60/65 (в сегодняшних злотых), сумма по всем сценариям
  let taxTotal = 0
  let withdrawnTotal = 0

  for (let s = 0; s < PATHS; s++) {
    const legs = legTpl.map((l) => ({ type: l.type, v: p.capital * l.share, b: p.basis * l.share }))
    let infl = 1
    let done = horizon
    if (real) real[0][s] = p.capital
    for (let t = 0; t < horizon; t++) {
      const age = p.age + t
      const zus = age >= p.zusAge ? p.zus * 12 * infl : 0
      const need = Math.max(0, p.monthly * 12 * infl - zus)
      const total = legs.reduce((a, l) => a + l.v, 0)
      let gross = 0
      const g = legs.map((l) => {
        const x = total > 0 ? grossFor(l.type, (need * l.v) / total, age, l.v > 0 ? Math.max(0, 1 - l.b / l.v) : 0, zus, rulesOk) : 0
        gross += x
        return x
      })
      if (gross > total + 1e-6) {
        done = t + (gross > 0 ? total / gross : 0) // хватило на часть года
        if (real) for (let u = t + 1; u <= horizon; u++) real[u][s] = 0
        break
      }
      const tax = gross - need
      taxTotal += tax / infl
      withdrawnTotal += need / infl
      if (age < RULES.ikzeAge) taxEarly += tax / infl
      const yi = Math.floor(SEQ_U[s][t] * hist.length)
      const r = yearR[yi]
      legs.forEach((l, i) => {
        if (l.v > 0) l.b -= (l.b * g[i]) / l.v
        l.v = (l.v - g[i]) * (1 + r)
      })
      infl *= 1 + hist[yi].cpi
      if (real) real[t + 1][s] = legs.reduce((a, l) => a + l.v, 0) / infl
    }
    lasted[s] = done
  }

  const sorted = Float64Array.from(lasted).sort()
  const q = (arr, x) => arr[Math.min(arr.length - 1, Math.floor(x * arr.length))]
  const need = p.targetAge - p.age
  const res = {
    horizon,
    p10: q(sorted, 0.1),
    p50: q(sorted, 0.5),
    p90: q(sorted, 0.9),
    success: lasted.filter((x) => x >= need - 1e-9).length / PATHS,
    rulesOk,
    taxEarly: Math.max(0, taxEarly / PATHS),
    taxShare: withdrawnTotal > 0 ? Math.max(0, taxTotal / (taxTotal + withdrawnTotal)) : 0,
  }
  if (real) {
    res.bands = real.map((row) => {
      const r = Float64Array.from(row).sort()
      return { p10: q(r, 0.1), p50: q(r, 0.5), p90: q(r, 0.9) }
    })
  }
  return res
}

// Самая большая сумма в месяц, при которой деньги доживают до targetAge в `level` сценариев
export function safeMonthly(p, level = 0.9) {
  let lo = 0
  let hi = p.capital / 12 // всё за год — заведомо не хватит
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2
    if (runRetirement({ ...p, monthly: m }).success >= level) lo = m
    else hi = m
  }
  return lo
}

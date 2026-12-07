import { MARKET } from '../data/market.js'
import { CPI_NOV } from '../data/edo.js'
import { LIMITS_2027, TARIFF, skalaTax } from '../data/accounts.js'
import { PRICES_PLN, MARKET_KEYS } from './portfolio.js'
import { VENUE_PRICES_FUTURE } from './instruments.js'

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
  // Те же годы для реальных ETF на площадках: зарубежные (IWDA, CSPX, IGLN…) и GPW (PZU ETF с PLN-хеджем и др.).
  // У ETF с хеджем — доходность индекса в USD того года плюс сегодняшняя разница ставок PLN − USD
  const rv = Object.fromEntries(
    Object.entries(VENUE_PRICES_FUTURE).map(([venue, pr]) => [
      venue,
      { ...Object.fromEntries(MARKET_KEYS.map((k) => [k, pr[k][b] / pr[k][a] - 1])), edo: r.edo },
    ]),
  )
  ALL_HIST_YEARS.push({ year: y, r, rv, cpi: CPI_NOV[y] / 100 })
}
// Будущее всегда собирается из всех лет — независимо от того, сколько лет человек копил:
// срок накоплений влияет на капитал, но не на то, каким будет рынок дальше.
export const HIST_YEARS = ALL_HIST_YEARS
// Наличные после закрытия счёта: номинальная доходность 0 в любом году
const CASH_R = HIST_YEARS.map(() => 0)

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

const NO_FEE = { fixed: 0, edoPct: 0, oki: 0 }
/**
 * Счета на старте пенсии. Если структура выбрана в блоке «Где держать» — p.pots (точные суммы, доли активов,
 * площадка ETF, сборы). Иначе — приблизительно: доли стоимости равны долям взносов, во всех счетах одни и те же
 * доли активов, цены без комиссий фондов («идеальные» ряды верха страницы).
 */
function potsOf(p) {
  if (p.pots) return p.pots
  const total = p.split.ike + p.split.ikze + p.split.taxable
  return ['ikze', 'ike', 'taxable']
    .filter((k) => p.split[k] > 0)
    .map((k) => {
      const share = p.split[k] / total
      return { type: k, venue: 'ideal', value: p.capital * share, basis: p.basis * share, mix: p.weights, fee: NO_FEE, sellCost: 0 }
    })
}

/**
 * Сколько снять «брутто» со счёта, чтобы получить net на руки в этом году.
 * profit — доля прибыли в стоимости счёта; other — прочий облагаемый доход года (пенсия ZUS).
 */
function grossFor(type, net, age, profit, other, rulesOk) {
  if (net <= 0) return 0
  const belka = (n) => n / (1 - TARIFF.belka * profit)
  if (type === 'taxable') return belka(net)
  if (type === 'oki') return net // в OKI налог платится ежегодно со стоимости, при выплате — ничего
  if (type === 'cash') return net // выведенные деньги: налог уже заплачен при закрытии счёта
  if (type === 'ike') return rulesOk && age >= RULES.ikeAge ? net : belka(net) // до 60 — zwrot: 19% с прибыли
  // IKZE: частями — только после 65 (и взносах в 5 годах), 10% с каждой выплаты.
  // До 65 частичного вывода нет — только zwrot всего счёта (см. closeAccount).
  return net / (1 - TARIFF.ikzeExit)
}

/**
 * Закрыть счёт целиком: деньги после налога выведены — на этом инвестиции заканчиваются. Дальше это наличные
 * на руках: без доходности и без налогов, тратятся постепенно и обесцениваются инфляцией. Возвращает налог.
 *  IKE: до 60 (или при взносах меньше чем в 5 годах) — zwrot, 19% с прибыли; с 60 — без налога.
 *  IKZE: с 65 — 10% со всей суммы; раньше — zwrot: вся сумма за один год идёт в доход по шкале PIT
 *  вместе с прочими доходами (пенсия ZUS) — даже у JDG на ryczałcie.
 */
function closeAccount(legs, type, age, other, rulesOk) {
  const open = legs.filter((l) => l.type === type && l.v > 0)
  const amount = open.reduce((a, l) => a + l.v, 0)
  if (amount <= 0) return 0
  let tax = 0
  if (type === 'ike') tax = rulesOk && age >= RULES.ikeAge ? 0 : TARIFF.belka * open.reduce((a, l) => a + Math.max(0, l.v - l.b), 0)
  else if (type === 'ikze') tax = rulesOk && age >= RULES.ikzeAge ? TARIFF.ikzeExit * amount : skalaTax(other + amount) - skalaTax(other)
  for (const l of open) {
    l.v -= (tax * l.v) / amount
    l.b = l.v
    l.type = 'cash'
    l.fee = NO_FEE
    l.sellCost = 0
    l.yearR = CASH_R
  }
  return tax
}

/**
 * План снятия с IKE и IKZE: { ike: { mode, age }, ikze: { mode, age } }.
 *  mode 'parts' — снимать частями начиная с age (IKE: 0 = сразу с выхода; IKZE: не раньше 65);
 *  mode 'close' — не трогать до age, в этом возрасте закрыть счёт целиком и перевести деньги на обычный счёт.
 * Если остальных денег не хватает раньше — модель отступает от плана (см. res.ikeForcedShare, res.zwrotShare).
 */
export const DEFAULT_PLAN = { ike: { mode: 'parts', age: 0 }, ikze: { mode: 'parts', age: RULES.ikzeAge } }
function normPlan(plan = DEFAULT_PLAN, age) {
  const ike = plan.ike || DEFAULT_PLAN.ike
  const ikze = plan.ikze || DEFAULT_PLAN.ikze
  return {
    ikeFrom: Math.max(age, ike.age || 0),
    ikeClose: ike.mode === 'close' ? Math.max(age, ike.age || 0) : null,
    ikzeFrom: ikze.mode === 'close' ? Infinity : Math.max(age, RULES.ikzeAge, ikze.age || 0),
    ikzeClose: ikze.mode === 'close' ? Math.max(age, ikze.age || 0) : null,
  }
}

/**
 * Прогон всех сценариев.
 *  p: { capital, basis, split | pots, weights, monthly, age, targetAge, haircut, zus, zusAge, savedYears }
 *  split — взносы по счетам из splitContributions (приблизительно), pots — точные счета из simulateStructure
 *  detail: собирать ли перцентили стоимости по годам и налоги (для графика)
 */
export function runRetirement(p, { detail = false } = {}) {
  const horizon = MAX_AGE - p.age
  const rulesOk = p.savedYears >= RULES.minYears
  const hist = HIST_YEARS
  // Годовая доходность каждого счёта при ежегодной ребалансировке внутри счёта к его долям
  const legTpl = potsOf(p)
    .filter((x) => x.value > 0)
    .map((x) => ({
      ...x,
      yearR: hist.map((h) => {
        const src = x.venue === 'ideal' ? h.r : h.rv[x.venue]
        return Object.entries(x.mix).reduce((s, [k, w]) => s + w * (src[k] + (EQUITY.includes(k) ? -p.haircut : 0)), 0)
      }),
    }))
  const lasted = new Float64Array(PATHS)
  const real = detail ? Array.from({ length: horizon + 1 }, () => new Float64Array(PATHS)) : null
  let taxEarly = 0 // налоги до 60/65 (в сегодняшних злотых), сумма по всем сценариям
  let taxTotal = 0
  let withdrawnTotal = 0
  let costTotal = 0 // сборы за счета, налог OKI и комиссии за продажу
  let zwrotCount = 0 // в скольких сценариях IKZE пришлось закрыть досрочно (не по плану)
  const zwrotAges = []
  let ikeForced = 0 // в скольких сценариях IKE пришлось начать раньше плана
  const ikeForcedAges = []
  const closeTax = { ike: 0, ikze: 0 } // налог при плановом закрытии счетов (в сегодняшних злотых), сумма по сценариям
  const ikzeOpen = (age) => rulesOk && age >= RULES.ikzeAge
  const plan = normPlan(p.plan, p.age)

  for (let s = 0; s < PATHS; s++) {
    const legs = legTpl.map((l) => ({ ...l, v: l.value, b: l.basis }))
    let ikeForcedHere = false
    let infl = 1
    let done = horizon
    if (real) real[0][s] = p.capital
    for (let t = 0; t < horizon; t++) {
      const age = p.age + t
      const zus = age >= p.zusAge ? p.zus * 12 * infl : 0
      const need = Math.max(0, p.monthly * 12 * infl - zus)
      // Сборы за год: плата за счёт, % от EDO в Super IKE, налог OKI со стоимости EDO сверх освобождения
      let fees = 0
      for (const l of legs) {
        if (l.v <= 0) continue
        const edoV = l.v * (l.mix.edo || 0)
        const fee = Math.min(l.v, l.fee.fixed + l.fee.edoPct * edoV + l.fee.oki * Math.max(edoV - LIMITS_2027.okiSavings, 0))
        l.v -= fee
        fees += fee
      }
      let taxYear = 0
      // Плановое закрытие счетов в этом возрасте
      for (const type of ['ike', 'ikze']) {
        if (age !== (type === 'ike' ? plan.ikeClose : plan.ikzeClose)) continue
        const tx = closeAccount(legs, type, age, zus, rulesOk)
        taxYear += tx
        closeTax[type] += tx / infl
      }
      // Снимаем пропорционально со всех счетов, открытых по плану; IKZE до 65 частями нельзя вообще
      const byPlan = (l) => (l.type === 'ike' ? age >= plan.ikeFrom : l.type === 'ikze' ? ikzeOpen(age) && age >= plan.ikzeFrom : true)
      const byLaw = (l) => l.type !== 'ikze' || ikzeOpen(age)
      let total = 0
      let gross = 0
      let yearPlan = []
      const planYear = (allowed) => {
        const avail = legs.map((l) => l.v > 0 && allowed(l))
        total = legs.reduce((a, l, i) => a + (avail[i] ? l.v : 0), 0)
        gross = 0
        yearPlan = legs.map((l, i) => {
          if (!avail[i] || total <= 0) return { x: 0, tax: 0 }
          const net = (need * l.v) / total
          const afterTax = grossFor(l.type, net, age, Math.max(0, 1 - l.b / l.v), zus, rulesOk)
          const x = afterTax / (1 - l.sellCost * (1 - (l.mix.edo || 0))) // комиссия и обмен валюты при продаже ETF
          gross += x
          return { x, tax: afterTax - net }
        })
      }
      // Не хватает: доступных денег меньше, чем нужно снять (или доступных счетов нет вовсе)
      const short = () => need > 0 && (total <= 0 || gross > total + 1e-6)
      planYear(byPlan)
      // По плану не хватает — берём и с отложенных счетов (IKE раньше плана, IKZE частями после 65)
      if (short() && legs.some((l) => l.v > 0 && !byPlan(l) && byLaw(l))) {
        if (!ikeForcedHere && legs.some((l) => l.type === 'ike' && l.v > 0 && !byPlan(l))) {
          ikeForcedHere = true
          ikeForced++
          ikeForcedAges.push(age)
        }
        planYear(byLaw)
      }
      // И этого не хватает, а IKZE до 65 частями не снять — приходится закрыть его целиком (zwrot)
      if (short() && !ikzeOpen(age) && legs.some((l) => l.type === 'ikze' && l.v > 0)) {
        taxYear += closeAccount(legs, 'ikze', age, zus, rulesOk)
        zwrotCount++
        zwrotAges.push(age)
        planYear(byLaw)
      }
      const g = yearPlan.map((x) => x.x)
      for (const x of yearPlan) {
        taxYear += x.tax
      }
      fees += gross - yearPlan.reduce((a, x) => a + x.tax, 0) - (total > 0 ? need : 0)
      if (short()) {
        done = t + (gross > 0 && total > 0 ? total / gross : 0) // хватило на часть года
        if (real) for (let u = t + 1; u <= horizon; u++) real[u][s] = 0
        break
      }
      taxTotal += taxYear / infl
      costTotal += fees / infl
      withdrawnTotal += need / infl
      if (age < RULES.ikzeAge) taxEarly += taxYear / infl
      const yi = Math.floor(SEQ_U[s][t] * hist.length)
      legs.forEach((l, i) => {
        if (l.v > 0) l.b -= (l.b * g[i]) / l.v
        l.v = (l.v - g[i]) * (1 + l.yearR[yi])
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
    taxShare: withdrawnTotal > 0 ? Math.max(0, taxTotal / (taxTotal + costTotal + withdrawnTotal)) : 0,
    costShare: withdrawnTotal > 0 ? Math.max(0, costTotal / (taxTotal + costTotal + withdrawnTotal)) : 0,
    zwrotShare: zwrotCount / PATHS,
    zwrotAge: zwrotAges.length ? zwrotAges.sort((a, b) => a - b)[Math.floor(zwrotAges.length / 2)] : null,
    ikeForcedShare: ikeForced / PATHS,
    ikeForcedAge: ikeForcedAges.length ? ikeForcedAges.sort((a, b) => a - b)[Math.floor(ikeForcedAges.length / 2)] : null,
    closeTax: { ike: closeTax.ike / PATHS, ikze: closeTax.ikze / PATHS },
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
  let hi = p.capital / 12 + 1 // всё за год — заведомо не хватит
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2
    if (runRetirement({ ...p, monthly: m }).success >= level) lo = m
    else hi = m
  }
  return lo
}

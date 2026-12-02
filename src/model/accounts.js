import { MARKET } from '../data/market.js'
import { edoEarlyFee } from '../data/edo.js'
import { TARIFF, LIMITS_2027, ETF_LINES, ikzeRefund, ikzeLimit } from '../data/accounts.js'
import {
  CONTRIBUTION_IDX,
  DEFAULT_YEARS,
  MAX_YEARS,
  START_AMOUNT,
  YEARLY_AMOUNT,
  edoTranche,
  DEFAULT_WEIGHTS,
  MARKET_KEYS,
} from './portfolio.js'
import { VENUE_PRICES } from './instruments.js'

const N = MARKET.months.length
const LAST = N - 1

/**
 * Где лежит рыночная часть (ETF и золото). Каждый «подсчёт» — свои издержки и налог при выводе.
 *  cap — максимальный взнос в этот подсчёт за год (лимит IKZE); остаток уходит в следующий.
 */
function marketLegs(kind, ikzeCap) {
  switch (kind) {
    case 'pko':
      return [{ id: 'pko', costs: TARIFF.superIke, venue: 'gpw', ike: true }]
    case 'alior':
      return [{ id: 'alior-ike', costs: TARIFF.alior, venue: 'foreign', ike: true }]
    case 'taxable':
      return [brokerLeg()]
    case 'ikze+pko':
      return [
        { id: 'alior-ikze', costs: TARIFF.alior, venue: 'foreign', ikze: true, cap: ikzeCap },
        { id: 'pko', costs: TARIFF.superIke, venue: 'gpw', ike: true },
      ]
    default:
      throw new Error(`Неизвестный тип рыночного счёта: ${kind}`)
  }
}

const brokerLeg = () => ({ id: 'broker', costs: TARIFF.alior, venue: 'foreign', belka: true })

// Подписи счетов для пенсионного блока
const POT_LABELS = {
  'pko-ike': 'PKO Super IKE',
  'alior-ike': 'Alior IKE',
  'alior-ikze': 'Alior IKZE',
  'edo-ikze': 'IKZE-Obligacje',
  'edo-oki': 'OKI (EDO)',
  'edo-taxable': 'EDO на обычном счёте',
  broker: 'Обычный брокерский счёт',
  cash: 'Деньги на счёте',
}

// yearNo — номер взноса с начала (0 — первый): для акций брокера, действующих первые годы
const commissionOf = (c, amount, yearNo = Infinity) =>
  c.commission > 0 && yearNo >= (c.promoYears || 0) ? Math.max(c.commission * amount, c.minCommission || 0) : 0

/**
 * Симуляция одной структуры счетов (взнос делится по целевым долям, без продаж).
 * EDO сверх лимита IKZE (если IKZE для EDO не хватает) уходит на обычный счёт с налогом Белки.
 * Всё, что не влезает в годовой лимит IKE, — на обычные счета (EDO с Белкой, ETF у брокера).
 * Ежегодные сборы и налоги списываются из следующего январского взноса,
 * возврат PIT за IKZE добавляется к следующему взносу — из кармана start, затем yearly в год.
 * В конце всё переводится в деньги «на руки»: налоги при выводе, комиссии за продажу, выкуп EDO.
 */
export function simulateStructure(
  struct,
  { tax: taxRegime = { regime: 'ryczalt', rate: 0.12 }, prices = VENUE_PRICES, weights = DEFAULT_WEIGHTS, startYears = DEFAULT_YEARS, start = START_AMOUNT, yearly = YEARLY_AMOUNT } = {},
) {
  const years = Math.min(MAX_YEARS, Math.max(1, Math.round(startYears)))
  const startCiPos = MAX_YEARS - years
  const offset = CONTRIBUTION_IDX[startCiPos]
  const W = { edo: 0, ...Object.fromEntries(MARKET_KEYS.map((k) => [k, 0])), ...weights }
  const MARKET_W = MARKET_KEYS.reduce((s, k) => s + W[k], 0)
  // Обмен валюты не нужен для ETF в злотых (польские акции на GPW)
  const fxOf = (leg, k, amount) => (ETF_LINES[leg.venue][k].local ? 0 : (leg.costs.fx || 0) * amount)
  const cap = ikzeLimit(taxRegime)
  const legs = marketLegs(struct.market, cap).map((l) => ({
    ...l,
    units: Object.fromEntries(MARKET_KEYS.map((k) => [k, 0])),
    basis: Object.fromEntries(MARKET_KEYS.map((k) => [k, 0])),
    contributed: 0,
  }))
  const usesSuperIke = struct.edo === 'ike' || legs.some((l) => l.id === 'pko')
  const tranches = []
  const edoValue = new Array(N).fill(0)
  const grossValue = new Array(N).fill(0)
  const cost = { commissions: 0, fx: 0, accountFees: 0, edoRedeem: 0 }
  const tax = { belka: 0, oki: 0, exit: 0 }
  let refunds = 0
  let pendingRefund = 0
  let lastCi = 0
  let ikzeYear = 0 // взнос в IKZE за последний январь (для отчёта)
  let edoOverflow = 0 // сколько EDO не влезло в лимит IKZE и куплено на обычный счёт
  let ikeOverflow = 0 // сколько не влезло в лимит IKE и ушло на обычные счета
  const overflowLeg = () => {
    let l = legs.find((x) => x.belka)
    if (!l) {
      l = { ...brokerLeg(), units: Object.fromEntries(MARKET_KEYS.map((k) => [k, 0])), basis: Object.fromEntries(MARKET_KEYS.map((k) => [k, 0])), contributed: 0 }
      legs.push(l)
    }
    return l
  }

  // Каждый транш EDO помнит, на каком счёте лежит: 'ike' | 'ikze' | 'oki' | 'taxable'
  const edoAt = (i, wrap) => tranches.reduce((s, t) => s + (!wrap || t.wrap === wrap ? t.values[i] : 0), 0)
  const buyEdo = (i, amount, wrap) => {
    if (amount <= 0) return
    const t = edoTranche(i, amount, { taxRate: wrap === 'taxable' ? TARIFF.belka : 0 })
    tranches.push({ ...t, wrap })
  }

  // Сборы за период между месяцами from и to
  function periodCosts(from, to) {
    const months = to - from
    if (months <= 0) return 0
    let due = 0
    const frac = months / 12
    if (usesSuperIke) due += TARIFF.superIke.fixedYear * frac
    if (struct.edo === 'ike') due += TARIFF.superIke.edoPctYear * edoAt(to, 'ike') * frac
    if (struct.edo === 'ikze') due += TARIFF.ikzeObligacje.fixedYear * frac
    cost.accountFees += due
    if (struct.edo === 'oki') {
      let sum = 0
      for (let j = from + 1; j <= to; j++) sum += edoAt(j, 'oki')
      const avg = sum / months
      const t = Math.max(avg - LIMITS_2027.okiSavings, 0) * TARIFF.oki.rate * frac
      tax.oki += t
      due += t
    }
    return due
  }

  for (let i = offset; i < N; i++) {
    edoValue[i] = edoAt(i)
    const c = CONTRIBUTION_IDX.includes(i) ? (i === offset ? start : yearly) : 0
    if (c > 0) {
      let cash = c
      if (i > offset) cash -= periodCosts(lastCi, i)
      cash += pendingRefund
      refunds += pendingRefund
      pendingRefund = 0
      let ikzeIn = 0

      // EDO: [счёт, сумма]
      const edoAmt = cash * W.edo
      const edoPlan = []
      if (struct.edo === 'ikze') {
        const inIkze = Math.min(edoAmt, cap)
        edoPlan.push(['ikze', inIkze], ['taxable', edoAmt - inIkze])
        edoOverflow += edoAmt - inIkze
        ikzeIn += inIkze
      } else {
        edoPlan.push([struct.edo, edoAmt])
      }

      // ETF и золото: заполняем подсчёта по очереди (сначала IKZE до лимита)
      let marketLeft = cash * MARKET_W
      const marketPlan = []
      for (const leg of MARKET_W > 0 ? [...legs] : []) {
        const legAmt = leg.cap ? Math.min(marketLeft, leg.cap) : marketLeft
        marketLeft -= legAmt
        marketPlan.push([leg, legAmt])
      }

      // Лимит IKE: EDO и ETF в одном IKE делят его пропорционально, излишек — на обычные счета
      const ikeWant = edoPlan.reduce((a, [w, x]) => a + (w === 'ike' ? x : 0), 0) + marketPlan.reduce((a, [l, x]) => a + (l.ike ? x : 0), 0)
      if (ikeWant > LIMITS_2027.ike) {
        const keep = LIMITS_2027.ike / ikeWant
        ikeOverflow += ikeWant - LIMITS_2027.ike
        for (const e of [...edoPlan]) if (e[0] === 'ike') { edoPlan.push(['taxable', e[1] * (1 - keep)]); e[1] *= keep }
        for (const e of [...marketPlan]) if (e[0].ike) { marketPlan.push([overflowLeg(), e[1] * (1 - keep)]); e[1] *= keep }
      }

      for (const [w, x] of edoPlan) buyEdo(i, x, w)
      for (const [leg, legAmt] of marketPlan) {
        if (legAmt <= 0) continue
        leg.contributed += legAmt
        if (leg.ikze) ikzeIn += legAmt
        for (const k of MARKET_KEYS) {
          const amt = (legAmt * W[k]) / MARKET_W
          if (amt <= 0) continue
          const com = commissionOf(leg.costs, amt, CONTRIBUTION_IDX.indexOf(i) - startCiPos)
          const fx = fxOf(leg, k, amt)
          cost.commissions += com
          cost.fx += fx
          leg.units[k] += (amt - com - fx) / prices[leg.venue][k][i]
          leg.basis[k] += amt
        }
      }

      pendingRefund = ikzeRefund(taxRegime, ikzeIn) // возврат налога придёт весной, вложим со следующим взносом
      ikzeYear = ikzeIn
      edoValue[i] = edoAt(i)
      lastCi = i
    }
    for (const t of tranches) tax.belka += t.taxPaid[i]
    grossValue[i] =
      edoValue[i] + legs.reduce((s, l) => s + MARKET_KEYS.reduce((a, k) => a + l.units[k] * prices[l.venue][k][i], 0), 0)
  }

  /*
   * Что лежит на каждом счёте в месяце i (до продажи и налогов при выводе) — для пенсионного блока.
   * mix — доли активов внутри счёта, fee — ежегодные сборы, sellCost — комиссия и обмен валюты при продаже ETF.
   */
  function potsAt(i, extraCash) {
    const pots = []
    const zero = () => Object.fromEntries(['edo', ...MARKET_KEYS].map((k) => [k, 0]))
    const add = (id, type, venue, fee, sellCost) => {
      let p = pots.find((x) => x.id === id)
      if (!p) pots.push((p = { id, label: POT_LABELS[id], type, venue, value: 0, basis: 0, mix: zero(), fee, sellCost }))
      return p
    }
    const NO_FEE = { fixed: 0, edoPct: 0, oki: 0 }
    const pkoPot = () => add('pko-ike', 'ike', 'gpw', { fixed: TARIFF.superIke.fixedYear, edoPct: TARIFF.superIke.edoPctYear, oki: 0 }, TARIFF.superIke.commission)
    for (const t of tranches) {
      const v = t.values[i]
      if (v <= 0) continue
      const p =
        t.wrap === 'ike'
          ? pkoPot()
          : t.wrap === 'ikze'
            ? add('edo-ikze', 'ikze', 'foreign', { ...NO_FEE, fixed: TARIFF.ikzeObligacje.fixedYear }, 0)
            : t.wrap === 'oki'
              ? add('edo-oki', 'oki', 'foreign', { ...NO_FEE, oki: TARIFF.oki.rate }, 0)
              : add('edo-taxable', 'taxable', 'foreign', NO_FEE, 0)
      p.value += v
      p.basis += t.nominal[i]
      p.mix.edo += v
    }
    for (const leg of legs) {
      const vals = MARKET_KEYS.map((k) => leg.units[k] * prices[leg.venue][k][i])
      const total = vals.reduce((a, b) => a + b, 0)
      if (total <= 0) continue
      const sell = (leg.costs.commission || 0) + (leg.costs.fx || 0)
      const p =
        leg.id === 'pko'
          ? pkoPot()
          : add(leg.id, leg.ikze ? 'ikze' : leg.belka ? 'taxable' : 'ike', leg.venue, NO_FEE, sell)
      MARKET_KEYS.forEach((k, j) => (p.mix[k] += vals[j]))
      p.value += total
      p.basis += MARKET_KEYS.reduce((a, k) => a + leg.basis[k], 0)
    }
    // Возврат PIT за последний взнос минус сборы за неполный год — деньги на обычном счёте
    if (extraCash > 0) {
      const p = add('cash', 'taxable', 'foreign', NO_FEE, 0)
      p.value += extraCash
      p.basis += extraCash
      p.mix.edo += extraCash
    } else if (extraCash < 0 && pots.length) {
      const big = pots.reduce((a, b) => (b.value > a.value ? b : a))
      const k = (big.value + extraCash) / big.value
      big.value *= k
      for (const key in big.mix) big.mix[key] *= k
    }
    for (const p of pots) for (const key in p.mix) p.mix[key] = p.value > 0 ? p.mix[key] / p.value : 0
    return pots
  }

  // --- вывод денег в последнем месяце ---
  let cash = -periodCosts(lastCi, LAST) // сборы за неполный год
  cash += pendingRefund // возврат PIT за последний взнос
  refunds += pendingRefund
  const pots = potsAt(LAST, cash)

  // EDO
  for (const t of tranches) {
    const v = t.values[LAST]
    const nom = t.nominal[LAST]
    const bonds = nom / 100
    const accruedPerBond = Math.max(v / bonds - 100, 0)
    // Выкуп при выводе из IKE/IKZE — без комиссии (лист эмиссионный), иначе — досрочный выкуп с комиссией
    const fee = t.wrap === 'ike' || t.wrap === 'ikze' ? 0 : bonds * Math.min(edoEarlyFee(t.series[LAST]), accruedPerBond)
    cost.edoRedeem += fee
    let net = v - fee
    if (t.wrap === 'taxable') {
      const t19 = Math.max(v - nom - fee, 0) * TARIFF.belka
      tax.belka += t19
      net -= t19
    }
    if (t.wrap === 'ikze') {
      const t10 = net * TARIFF.ikzeExit
      tax.exit += t10
      net -= t10
    }
    cash += net
  }

  // ETF и золото
  const legsOut = []
  for (const leg of legs) {
    let legNet = 0
    for (const k of MARKET_KEYS) {
      const proceeds = leg.units[k] * prices[leg.venue][k][LAST]
      if (proceeds <= 0) continue
      const com = commissionOf(leg.costs, proceeds)
      const fx = fxOf(leg, k, proceeds)
      cost.commissions += com
      cost.fx += fx
      let net = proceeds - com - fx
      if (leg.belka) {
        const t19 = Math.max(net - leg.basis[k], 0) * TARIFF.belka
        tax.exit += t19
        net -= t19
      }
      if (leg.ikze) {
        const t10 = net * TARIFF.ikzeExit
        tax.exit += t10
        net -= t10
      }
      legNet += net
    }
    legsOut.push({ id: leg.id, contributed: leg.contributed, net: legNet })
    cash += legNet
  }

  const costsTotal = cost.commissions + cost.fx + cost.accountFees + cost.edoRedeem
  const taxTotal = tax.belka + tax.oki + tax.exit
  return {
    key: struct.key,
    net: cash,
    gross: grossValue[LAST],
    grossValue: grossValue.slice(offset),
    edoFinal: edoValue[LAST],
    legs: legsOut,
    ikzeYear,
    edoOverflow,
    ikeOverflow,
    pots,
    cost,
    costsTotal,
    tax,
    taxTotal,
    refunds,
    contributed: start + (years - 1) * yearly,
  }
}

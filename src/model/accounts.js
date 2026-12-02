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
      return [{ id: 'pko', costs: TARIFF.superIke, venue: 'gpw' }]
    case 'alior':
      return [{ id: 'alior-ike', costs: TARIFF.alior, venue: 'foreign' }]
    case 'taxable':
      return [{ id: 'broker', costs: TARIFF.alior, venue: 'foreign', belka: true }]
    case 'ikze+pko':
      return [
        { id: 'alior-ikze', costs: TARIFF.alior, venue: 'foreign', ikze: true, cap: ikzeCap },
        { id: 'pko', costs: TARIFF.superIke, venue: 'gpw' },
      ]
    default:
      throw new Error(`Неизвестный тип рыночного счёта: ${kind}`)
  }
}

// yearNo — номер взноса с начала (0 — первый): для акций брокера, действующих первые годы
const commissionOf = (c, amount, yearNo = Infinity) =>
  c.commission > 0 && yearNo >= (c.promoYears || 0) ? Math.max(c.commission * amount, c.minCommission || 0) : 0

/**
 * Симуляция одной структуры счетов (взнос делится по целевым долям, без продаж).
 * EDO сверх лимита IKZE (если IKZE для EDO не хватает) уходит на обычный счёт с налогом Белки.
 * Ежегодные сборы и налоги списываются из следующего январского взноса,
 * возврат PIT за IKZE добавляется к следующему взносу — из кармана всегда 25 000 zł в год.
 * В конце всё переводится в деньги «на руки»: налоги при выводе, комиссии за продажу, выкуп EDO.
 */
export function simulateStructure(
  struct,
  { tax: taxRegime = { regime: 'ryczalt', rate: 0.12 }, prices = VENUE_PRICES, weights = DEFAULT_WEIGHTS, startYears = DEFAULT_YEARS } = {},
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
    const c = CONTRIBUTION_IDX.includes(i) ? (i === offset ? START_AMOUNT : YEARLY_AMOUNT) : 0
    if (c > 0) {
      let cash = c
      if (i > offset) cash -= periodCosts(lastCi, i)
      cash += pendingRefund
      refunds += pendingRefund
      pendingRefund = 0
      let ikzeIn = 0

      // EDO
      const edoAmt = cash * W.edo
      if (struct.edo === 'ikze') {
        const inIkze = Math.min(edoAmt, cap)
        buyEdo(i, inIkze, 'ikze')
        buyEdo(i, edoAmt - inIkze, 'taxable')
        edoOverflow += edoAmt - inIkze
        ikzeIn += inIkze
      } else {
        buyEdo(i, edoAmt, struct.edo)
      }

      // ETF и золото: заполняем подсчёта по очереди (сначала IKZE до лимита)
      let marketLeft = cash * MARKET_W
      for (const leg of MARKET_W > 0 ? legs : []) {
        const legAmt = leg.cap ? Math.min(marketLeft, leg.cap) : marketLeft
        marketLeft -= legAmt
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

  // --- вывод денег в последнем месяце ---
  let cash = -periodCosts(lastCi, LAST) // сборы за неполный год
  cash += pendingRefund // возврат PIT за последний взнос
  refunds += pendingRefund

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
    cost,
    costsTotal,
    tax,
    taxTotal,
    refunds,
    contributed: START_AMOUNT + (years - 1) * YEARLY_AMOUNT,
  }
}

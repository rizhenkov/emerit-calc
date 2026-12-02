import { MARKET } from '../data/market.js'
import { edoEarlyFee } from '../data/edo.js'
import { TARIFF, LIMITS_2027 } from '../data/accounts.js'
import { PRICES_PLN, CONTRIBUTION_IDX, contributionAt, edoTranche } from './portfolio.js'

const N = MARKET.months.length
const LAST = N - 1
const W = { edo: 0.4, world: 0.25, sp500: 0.25, gold: 0.1 }
const MARKET_KEYS = ['world', 'sp500', 'gold']
const MARKET_W = W.world + W.sp500 + W.gold

/**
 * Где лежит рыночная часть (ETF и золото). Каждый «подсчёт» — свои издержки и налог при выводе.
 *  cap — максимальный взнос в этот подсчёт за год (лимит IKZE); остаток уходит в следующий.
 */
function marketLegs(kind) {
  switch (kind) {
    case 'pko':
      return [{ id: 'pko', costs: TARIFF.superIke }]
    case 'alior':
      return [{ id: 'alior-ike', costs: TARIFF.alior }]
    case 'taxable':
      return [{ id: 'broker', costs: TARIFF.alior, belka: true }]
    case 'ikze+pko':
      return [
        { id: 'alior-ikze', costs: TARIFF.alior, ikze: true, cap: LIMITS_2027.ikze },
        { id: 'pko', costs: TARIFF.superIke },
      ]
    default:
      throw new Error(`Неизвестный тип рыночного счёта: ${kind}`)
  }
}

const commissionOf = (c, amount) => (c.commission > 0 ? Math.max(c.commission * amount, c.minCommission || 0) : 0)

/**
 * Симуляция одной структуры счетов (взнос делится 40/25/25/10, без продаж).
 * Ежегодные сборы и налоги списываются из следующего январского взноса,
 * возврат PIT за IKZE добавляется к следующему взносу — из кармана всегда 25 000 zł в год.
 * В конце всё переводится в деньги «на руки»: налоги при выводе, комиссии за продажу, выкуп EDO.
 */
export function simulateStructure(struct, { pit = 0.12 } = {}) {
  const legs = marketLegs(struct.market).map((l) => ({
    ...l,
    units: { world: 0, sp500: 0, gold: 0 },
    basis: { world: 0, sp500: 0, gold: 0 },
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

  const edoAt = (i) => tranches.reduce((s, t) => s + t.values[i], 0)

  // Сборы за период между месяцами from и to
  function periodCosts(from, to) {
    const months = to - from
    if (months <= 0) return 0
    let due = 0
    const frac = months / 12
    if (usesSuperIke) due += TARIFF.superIke.fixedYear * frac
    if (struct.edo === 'ike') due += TARIFF.superIke.edoPctYear * edoValue[to] * frac
    if (struct.edo === 'ikze') due += TARIFF.ikzeObligacje.fixedYear * frac
    cost.accountFees += due
    if (struct.edo === 'oki') {
      let sum = 0
      for (let j = from + 1; j <= to; j++) sum += edoValue[j]
      const avg = sum / months
      const t = Math.max(avg - LIMITS_2027.okiSavings, 0) * TARIFF.oki.rate * frac
      tax.oki += t
      due += t
    }
    return due
  }

  for (let i = 0; i < N; i++) {
    edoValue[i] = edoAt(i)
    const c = contributionAt(i)
    if (c > 0) {
      let cash = c
      if (i > 0) cash -= periodCosts(lastCi, i)
      cash += pendingRefund
      refunds += pendingRefund
      pendingRefund = 0
      let ikzeIn = 0

      // EDO
      const edoAmt = cash * W.edo
      tranches.push(edoTranche(i, edoAmt, { taxRate: struct.edo === 'taxable' ? TARIFF.belka : 0 }))
      if (struct.edo === 'ikze') ikzeIn += edoAmt

      // ETF и золото: заполняем подсчёта по очереди (сначала IKZE до лимита)
      let marketLeft = cash * MARKET_W
      for (const leg of legs) {
        const legAmt = leg.cap ? Math.min(marketLeft, leg.cap) : marketLeft
        marketLeft -= legAmt
        leg.contributed += legAmt
        if (leg.ikze) ikzeIn += legAmt
        for (const k of MARKET_KEYS) {
          const amt = (legAmt * W[k]) / MARKET_W
          if (amt <= 0) continue
          const com = commissionOf(leg.costs, amt)
          const fx = (leg.costs.fx || 0) * amt
          cost.commissions += com
          cost.fx += fx
          leg.units[k] += (amt - com - fx) / PRICES_PLN[k][i]
          leg.basis[k] += amt
        }
      }

      pendingRefund = ikzeIn * pit // возврат PIT придёт весной, вложим со следующим взносом
      ikzeYear = ikzeIn
      edoValue[i] = edoAt(i)
      lastCi = i
    }
    for (const t of tranches) tax.belka += t.taxPaid[i]
    grossValue[i] =
      edoValue[i] + legs.reduce((s, l) => s + MARKET_KEYS.reduce((a, k) => a + l.units[k] * PRICES_PLN[k][i], 0), 0)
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
    const fee = struct.edo === 'ike' || struct.edo === 'ikze' ? 0 : bonds * Math.min(edoEarlyFee(t.series[LAST]), accruedPerBond)
    cost.edoRedeem += fee
    let net = v - fee
    if (struct.edo === 'taxable') {
      const t19 = Math.max(v - nom - fee, 0) * TARIFF.belka
      tax.belka += t19
      net -= t19
    }
    if (struct.edo === 'ikze') {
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
      const proceeds = leg.units[k] * PRICES_PLN[k][LAST]
      if (proceeds <= 0) continue
      const com = commissionOf(leg.costs, proceeds)
      const fx = (leg.costs.fx || 0) * proceeds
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
    grossValue,
    edoFinal: edoValue[LAST],
    legs: legsOut,
    ikzeYear,
    cost,
    costsTotal,
    tax,
    taxTotal,
    refunds,
    contributed: CONTRIBUTION_IDX.reduce((s, i) => s + contributionAt(i), 0),
  }
}

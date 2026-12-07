import { describe, it, expect } from 'bun:test'
import {
  simulate,
  portfolioXirr,
  maxDrawdown,
  calendarReturns,
  inflationAdjustedContributions,
  DEFAULT_WEIGHTS,
  MODES,
  MAX_YEARS,
} from '../src/model/portfolio.js'
import { simulateStructure } from '../src/model/accounts.js'
import { STRUCTURES } from '../src/data/accounts.js'
import { PRESETS } from '../src/data/presets.js'
import { SHOCKS, applyShock, lostDecade } from '../src/model/stress.js'
import { runRetirement, safeMonthly } from '../src/model/retirement.js'
import { retirementParams } from '../src/model/retirementParams.js'
import { RETIRE_DEFAULTS } from '../src/state/plan.js'
import { zl, frac, last, matchGolden } from './helpers.js'

/*
 * Эталонные цифры (регрессия): снимок того, что модель считает сейчас.
 * Упал тест — цифры изменились. Если изменение намеренное, обновите эталоны: bun run test:update
 * и проверьте diff в tests/golden глазами.
 */
const YEARS = [5, 15, MAX_YEARS]
const TAXES = { 'ryczałt 12%': { regime: 'ryczalt', rate: 0.12 }, 'skala 150 тыс.': { regime: 'skala', income: 150000 } }

describe('портфель: пресеты × режимы × периоды', () => {
  it('итоги', () => {
    const out = {}
    for (const pr of PRESETS)
      for (const m of MODES)
        for (const y of YEARS) {
          const s = simulate(pr.weights, m.key, { startYears: y })
          const worst = calendarReturns(s.twr).reduce((a, b) => (b.r < a.r ? b : a))
          out[`${pr.key} · ${m.key} · ${y}`] = {
            total: zl(last(s.total)),
            contributed: zl(last(s.contributed)),
            xirr: frac(portfolioXirr(s)),
            mdd: frac(maxDrawdown(s.twr).value),
            worstYear: `${worst.year}: ${frac(worst.r)}`,
            fees: zl(s.totalFees),
            sold: zl(s.totalSold),
          }
        }
    matchGolden('portfolio-presets', out)
  })
  it('взносы в сегодняшних злотых', () => {
    matchGolden('portfolio-real-contributions', Object.fromEntries(YEARS.map((y) => [y, zl(last(inflationAdjustedContributions(y)))])))
  })
})

describe('«Где держать»: структуры × налог × период', () => {
  it('итоги', () => {
    const out = {}
    for (const st of STRUCTURES)
      for (const [tn, tax] of Object.entries(TAXES))
        for (const y of [15, MAX_YEARS]) {
          const r = simulateStructure(st, { tax, weights: DEFAULT_WEIGHTS, startYears: y })
          out[`${st.key} · ${tn} · ${y}`] = {
            net: zl(r.net),
            gross: zl(r.gross),
            tax: zl(r.taxTotal),
            costs: zl(r.costsTotal),
            refunds: zl(r.refunds),
            ikeOverflow: zl(r.ikeOverflow),
            edoOverflow: zl(r.edoOverflow),
            pots: r.pots.map((p) => `${p.id}: ${zl(p.value)} / ${zl(p.basis)}`),
          }
        }
    matchGolden('accounts-structures', out)
  })
})

describe('стресс-тест', () => {
  it('шоки и потерянное десятилетие', () => {
    const out = {}
    for (const pr of PRESETS)
      for (const y of [15, MAX_YEARS]) {
        const s = simulate(pr.weights, 'none', { startYears: y })
        out[`${pr.key} · ${y}`] = {
          shocks: Object.fromEntries(SHOCKS.map((sh) => [sh.key, frac(applyShock(s, sh).change)])),
          lostDecade: Object.fromEntries(Object.entries(lostDecade(s)).map(([k, v]) => [k, Math.abs(v) < 2 ? frac(v) : zl(v)])),
        }
      }
    matchGolden('stress', out)
  })
})

describe('пенсия', () => {
  const summary = (r) => ({
    success: frac(r.success),
    p10: frac(r.p10),
    p50: frac(r.p50),
    p90: frac(r.p90),
    taxShare: frac(r.taxShare),
    costShare: frac(r.costShare),
    taxEarly: zl(r.taxEarly),
    zwrotShare: frac(r.zwrotShare),
    zwrotAge: r.zwrotAge,
    ikeForcedShare: frac(r.ikeForcedShare),
    closeTax: { ike: zl(r.closeTax.ike), ikze: zl(r.closeTax.ikze) },
  })
  const run = (inputs, { structure = null, years = 15, mode = 'none', tax = TAXES['ryczałt 12%'] } = {}) => {
    const p = retirementParams({ weights: DEFAULT_WEIGHTS, mode, inputs: { ...RETIRE_DEFAULTS, ...inputs }, savedYears: years, structure, tax })
    return { capital: zl(p.capital), basis: zl(p.basis), ...summary(runRetirement(p)) }
  }
  const byKey = (k) => STRUCTURES.find((s) => s.key === k)

  it('приблизительные счета: обёртка × возраст × период', () => {
    const out = {}
    for (const wrapper of ['ike', 'ikze', 'taxable'])
      for (const age of [55, 60, 67])
        for (const years of [4, 15, MAX_YEARS]) out[`${wrapper} · ${age} · ${years}`] = run({ wrapper, age }, { years })
    matchGolden('retirement-approx', out)
  })
  it('точные счета из «Где держать»', () => {
    const out = {}
    for (const st of STRUCTURES)
      for (const age of [55, 62]) out[`${st.key} · ${age}`] = run({ age, zus: 2000 }, { structure: st })
    matchGolden('retirement-structures', out)
  })
  it('стратегии снятия IKE / IKZE', () => {
    const plans = {
      'IKE сразу, IKZE с 65': { ikeMode: 'parts', ikeAge: 0, ikzeMode: 'parts', ikzeAge: 65 },
      'IKE с 60, IKZE с 65': { ikeMode: 'parts', ikeAge: 60, ikzeMode: 'parts', ikzeAge: 65 },
      'IKE закрыть в 58': { ikeMode: 'close', ikeAge: 58, ikzeMode: 'parts', ikzeAge: 65 },
      'IKZE закрыть сразу': { ikeMode: 'parts', ikeAge: 0, ikzeMode: 'close', ikzeAge: 0 },
      'IKZE разом в 65': { ikeMode: 'parts', ikeAge: 0, ikzeMode: 'close', ikzeAge: 65 },
      'IKZE частями с 70': { ikeMode: 'parts', ikeAge: 0, ikzeMode: 'parts', ikzeAge: 70 },
    }
    const out = {}
    for (const [name, plan] of Object.entries(plans)) {
      out[`приблизительно IKZE+IKE · 56 · ${name}`] = run({ wrapper: 'ikze', age: 56, ...plan })
      out[`alior-ikze · 56 · ${name}`] = run({ age: 56, ...plan }, { structure: byKey('alior-ikze') })
    }
    matchGolden('retirement-strategies', out)
  })
  it('безопасная сумма в месяц', () => {
    const cases = {
      'по умолчанию': [{}, {}],
      'IKZE+IKE, 60': [{ wrapper: 'ikze' }, {}],
      'обычный счёт, 55, 25 лет': [{ wrapper: 'taxable', age: 55 }, { years: MAX_YEARS }],
      'superike, 60': [{}, { structure: byKey('superike') }],
      'alior-ikze, 58, IKZE закрыть сразу': [{ age: 58, ikzeMode: 'close', ikzeAge: 0 }, { structure: byKey('alior-ikze') }],
    }
    const out = {}
    for (const [name, [inputs, opt]] of Object.entries(cases)) {
      const p = retirementParams({
        weights: DEFAULT_WEIGHTS,
        mode: 'none',
        inputs: { ...RETIRE_DEFAULTS, ...inputs },
        savedYears: opt.years ?? 15,
        structure: opt.structure ?? null,
        tax: TAXES['ryczałt 12%'],
      })
      out[name] = zl(safeMonthly(p))
    }
    matchGolden('retirement-safe-monthly', out)
  })
})

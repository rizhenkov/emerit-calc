import { describe, it, expect } from 'bun:test'
import { simulate, contribOf, portfolioXirr, DEFAULT_WEIGHTS, MODES, MAX_YEARS } from '../src/model/portfolio.js'
import { simulateStructure } from '../src/model/accounts.js'
import { STRUCTURES, LIMITS_2027 } from '../src/data/accounts.js'
import { lostDecade, applyShock, SHOCKS } from '../src/model/stress.js'
import { runRetirement, safeMonthly } from '../src/model/retirement.js'
import { retirementParams } from '../src/model/retirementParams.js'
import { RETIRE_DEFAULTS } from '../src/state/plan.js'
import { zl, frac, last, matchGolden } from './helpers.js'

// Свои суммы взносов (поля «Сколько вкладываете» на шаге «Портфель») должны доходить до всех расчётов
const superike = STRUCTURES.find((s) => s.key === 'superike')
const CASES = {
  '0 + 60 тыс.': { start: 0, yearly: 60000 },
  '100 тыс. + 10 тыс.': { start: 100000, yearly: 10000 },
  '200 тыс. + 0': { start: 200000, yearly: 0 },
}

describe('свойства', () => {
  for (const [name, c] of Object.entries(CASES))
    for (const years of [5, 15, MAX_YEARS])
      it(`${name}, ${years} лет: внесено = старт + ежегодные`, () => {
        const s = simulate(DEFAULT_WEIGHTS, 'none', { startYears: years, ...c })
        expect(last(s.contributed)).toBe(c.start + c.yearly * (years - 1))
        expect(contribOf(s)).toEqual({ startYears: years, ...c })
      })
  it('без продаж расчёт линеен: вдвое больше взносов — вдвое больше итог, та же доходность', () => {
    for (const mode of ['none', 'contrib']) {
      const a = simulate(DEFAULT_WEIGHTS, mode, { start: 25000, yearly: 25000 })
      const b = simulate(DEFAULT_WEIGHTS, mode, { start: 50000, yearly: 50000 })
      expect(last(b.total)).toBeCloseTo(2 * last(a.total), 4)
      expect(portfolioXirr(b)).toBeCloseTo(portfolioXirr(a), 9)
    }
  })
  it('взнос больше лимита IKE — излишек уходит на обычный счёт', () => {
    expect(simulateStructure(superike, { yearly: 25000 }).ikeOverflow).toBe(0)
    const r = simulateStructure(superike, { yearly: 60000 })
    // ≈ (взнос − лимит) × 14 лет; чуть меньше — из взноса сначала вычитаются сборы
    const plain = (60000 - LIMITS_2027.ike) * 14
    expect(r.ikeOverflow).toBeLessThanOrEqual(plain)
    expect(r.ikeOverflow).toBeGreaterThan(plain * 0.99)
  })
  it('потерянное десятилетие продолжает взносы того же размера', () => {
    const s = simulate(DEFAULT_WEIGHTS, 'none', { yearly: 60000 })
    expect(lostDecade(s).added).toBe(600000)
    expect(lostDecade(simulate(DEFAULT_WEIGHTS, 'none', { yearly: 0 })).added).toBe(0)
  })
  it('пенсия берёт капитал из тех же взносов', () => {
    const p = retirementParams({ weights: DEFAULT_WEIGHTS, inputs: { ...RETIRE_DEFAULTS, start: 0, yearly: 60000 }, savedYears: 15 })
    expect(p.capital).toBeCloseTo(last(simulate(DEFAULT_WEIGHTS, 'none', { start: 0, yearly: 60000 }).total), 6)
  })
})

describe('эталоны для своих сумм', () => {
  it('портфель, структуры, стресс-тест, пенсия', () => {
    const out = {}
    for (const [name, c] of Object.entries(CASES)) {
      for (const m of MODES) {
        const s = simulate(DEFAULT_WEIGHTS, m.key, { startYears: 15, ...c })
        out[`портфель · ${name} · ${m.key}`] = { total: zl(last(s.total)), xirr: frac(portfolioXirr(s)), fees: zl(s.totalFees) }
      }
      const s = simulate(DEFAULT_WEIGHTS, 'none', { startYears: 15, ...c })
      out[`стресс · ${name}`] = {
        shocks: Object.fromEntries(SHOCKS.map((sh) => [sh.key, frac(applyShock(s, sh).change)])),
        lostDecadeFinal: zl(lostDecade(s).final),
      }
      for (const st of STRUCTURES) {
        const r = simulateStructure(st, { tax: { regime: 'ryczalt', rate: 0.12 }, weights: DEFAULT_WEIGHTS, startYears: 15, ...c })
        out[`счета · ${name} · ${st.key}`] = { net: zl(r.net), tax: zl(r.taxTotal), costs: zl(r.costsTotal), ikeOverflow: zl(r.ikeOverflow), edoOverflow: zl(r.edoOverflow) }
      }
      const p = retirementParams({ weights: DEFAULT_WEIGHTS, inputs: { ...RETIRE_DEFAULTS, wrapper: 'ikze', ...c }, savedYears: 15 })
      const r = runRetirement(p)
      out[`пенсия · ${name}`] = { capital: zl(p.capital), success: frac(r.success), taxShare: frac(r.taxShare), zwrotShare: frac(r.zwrotShare), safe: zl(safeMonthly(p)) }
    }
    matchGolden('custom-contributions', out)
  })
})

import { describe, it, expect } from 'bun:test'
import { skalaTax, SKALA, ikzeRefund } from '../src/data/accounts.js'
import { edoRate } from '../src/data/edo.js'
import {
  edoTranche,
  idxOf,
  xirr,
  maxDrawdown,
  simulate,
  portfolioXirr,
  calendarReturns,
  DEFAULT_WEIGHTS,
  KEYS,
  MODES,
  MAX_YEARS,
} from '../src/model/portfolio.js'
import { runRetirement, DEFAULT_PLAN } from '../src/model/retirement.js'
import { retirementParams } from '../src/model/retirementParams.js'
import { RETIRE_DEFAULTS } from '../src/state/plan.js'
import { last } from './helpers.js'

// Факты, проверенные вручную или по внешним источникам. Если тест падает — ошибка в модели, а не в эталоне.
describe('налоговая шкала PIT (константы проекта: 30 тыс. без налога, 12% до 120 тыс., 32% выше)', () => {
  it('считает налог по порогам', () => {
    expect(SKALA).toEqual({ free: 30000, threshold: 120000, low: 0.12, high: 0.32 })
    expect(skalaTax(0)).toBe(0)
    expect(skalaTax(30000)).toBeCloseTo(0, 6)
    expect(skalaTax(120000)).toBeCloseTo(10800, 6)
    expect(skalaTax(200000)).toBeCloseTo(10800 + 0.32 * 80000, 6)
  })
  it('вычет IKZE на ryczałcie — по ставке ryczałtu', () => {
    expect(ikzeRefund({ regime: 'ryczalt', rate: 0.12 }, 10000)).toBeCloseTo(1200, 6)
  })
})

describe('EDO сверены с официальными таблицами процентов', () => {
  it('EDO0122: 100 zł в январе 2012 → 156,01 zł к погашению в декабре 2021', () => {
    const t = edoTranche(idxOf('2011-12'), 100)
    expect(t.values[idxOf('2021-12')]).toBeCloseTo(156.01, 2)
  })
  it('EDO0123 — 9,55% в 10-м году, EDO0124 — 19,00%', () => {
    expect(edoRate(2013, 9)).toBeCloseTo(0.0955, 6)
    expect(edoRate(2014, 9)).toBeCloseTo(0.19, 6)
  })
})

describe('финансовые функции', () => {
  it('XIRR: −100 сегодня, +110 через год = 10%', () => {
    expect(xirr([{ t: 0, v: -100 }, { t: 1, v: 110 }])).toBeCloseTo(0.1, 6)
  })
  it('максимальная просадка', () => {
    expect(maxDrawdown([100, 120, 60, 90, 130])).toEqual({ value: -0.5, at: 2, peakAt: 1 })
  })
})

describe('свойства расчёта портфеля', () => {
  for (const mode of MODES.map((m) => m.key))
    for (const years of [15, MAX_YEARS])
      it(`${mode}, ${years} лет: стоимость = сумма частей, взносы = старт + ежегодные`, () => {
        const s = simulate(DEFAULT_WEIGHTS, mode, { startYears: years })
        s.total.forEach((v, i) => expect(KEYS.reduce((a, k) => a + s.values[k][i], 0)).toBeCloseTo(v, 4))
        expect(last(s.contributed)).toBe(25000 + 25000 * (years - 1))
        expect(s.months.length).toBe(s.total.length)
      })
  it('только EDO без продаж: стоимость не падает ни в одном месяце', () => {
    const s = simulate({ edo: 1, world: 0, sp500: 0, gold: 0, europe: 0, poland: 0 }, 'none', { startYears: MAX_YEARS })
    for (let i = 1; i < s.twr.length; i++) expect(s.twr[i]).toBeGreaterThanOrEqual(s.twr[i - 1] - 1e-12)
  })
  it('годовые доходности сходятся с итоговой доходностью по времени (TWR)', () => {
    const s = simulate(DEFAULT_WEIGHTS, 'none')
    const chained = calendarReturns(s.twr).reduce((a, y) => a * (1 + y.r), 1)
    expect(chained).toBeCloseTo(last(s.twr) / s.twr[0], 6)
  })
  it('XIRR портфеля между худшим и лучшим активом', () => {
    const x = portfolioXirr(simulate(DEFAULT_WEIGHTS, 'none'))
    const one = (k) => portfolioXirr(simulate({ edo: 0, world: 0, sp500: 0, gold: 0, europe: 0, poland: 0, [k]: 1 }, 'none'))
    const all = ['edo', 'world', 'sp500', 'gold'].map(one)
    expect(x).toBeGreaterThan(Math.min(...all))
    expect(x).toBeLessThan(Math.max(...all))
  })
})

describe('пенсия', () => {
  const p = retirementParams({ weights: DEFAULT_WEIGHTS, inputs: { ...RETIRE_DEFAULTS, wrapper: 'ikze' }, savedYears: 15 })
  it('план по умолчанию = поведение без плана', () => {
    expect(runRetirement({ ...p, plan: DEFAULT_PLAN })).toEqual(runRetirement({ ...p, plan: undefined }))
  })
  it('расчёт воспроизводим (генератор сценариев с фиксированным зерном)', () => {
    expect(runRetirement(p)).toEqual(runRetirement(p))
  })
  it('больше трат — шанс не выше', () => {
    expect(runRetirement({ ...p, monthly: 6000 }).success).toBeLessThanOrEqual(runRetirement({ ...p, monthly: 3000 }).success)
  })
  it('нет открытых по плану счетов — модель начинает IKE раньше плана, а не «не тратит» деньги', () => {
    const q = retirementParams({ weights: DEFAULT_WEIGHTS, inputs: { ...RETIRE_DEFAULTS, age: 55, wrapper: 'ike', ikeAge: 60 }, savedYears: 15 })
    const r = runRetirement(q)
    expect(r.ikeForcedShare).toBe(1)
    expect(r.success).toBe(runRetirement({ ...q, plan: { ike: { mode: 'parts', age: 0 } } }).success)
  })
})

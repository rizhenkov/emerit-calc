import { simulate } from './portfolio.js'
import { simulateStructure } from './accounts.js'
import { splitContributions } from './retirement.js'

/**
 * Параметры для runRetirement из того, что человек выбрал на странице.
 *  inputs — поля пенсии (age, start, yearly, monthly, targetAge, wrapper, haircut, zus, zusAge, ikeMode, ikeAge, ikzeMode, ikzeAge)
 *  structure — вариант из «Где держать» (точные счета) или null (приблизительно: f.wrapper)
 *  tax — налог в форме simulateStructure ({ regime: 'ryczalt', rate } | { regime: 'skala', income })
 */
export function retirementParams({ weights, mode = 'none', inputs: f, savedYears, structure = null, tax }) {
  const common = {
    monthly: f.monthly,
    age: f.age,
    targetAge: Math.max(f.targetAge, f.age + 1),
    haircut: f.haircut,
    zus: f.zus,
    zusAge: f.zusAge,
    savedYears,
    plan: { ike: { mode: f.ikeMode, age: f.ikeAge }, ikze: { mode: f.ikzeMode, age: f.ikzeAge } },
  }
  if (structure) {
    const r = simulateStructure(structure, { tax, weights, startYears: savedYears, start: f.start, yearly: f.yearly })
    const pots = r.pots.filter((x) => x.value > 0.5)
    return {
      ...common,
      capital: pots.reduce((a, x) => a + x.value, 0),
      basis: pots.reduce((a, x) => a + x.basis, 0),
      pots,
      contributed: r.contributed,
      refunds: r.refunds,
      ikeOverflow: r.ikeOverflow,
      edoOverflow: r.edoOverflow,
      weights,
    }
  }
  const s = simulate(weights, mode, { startYears: savedYears, start: f.start, yearly: f.yearly })
  const split = splitContributions(f.wrapper, f.start, f.yearly, savedYears)
  return {
    capital: s.total[s.total.length - 1],
    basis: split.ike + split.ikze + split.taxable,
    split,
    weights: s.weights,
    ...common,
  }
}

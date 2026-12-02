import { reactive, watch } from 'vue'
import { RYCZALT_RATES, STRUCTURES } from '../data/accounts.js'

/*
 * Общее состояние блока «Где держать» и пенсионного блока: налоговые настройки и выбранная
 * структура счетов. Хранится в браузере (только удобство). structure = null — человек ничего не выбрал,
 * тогда пенсионный блок спрашивает «Где лежат деньги» сам.
 */
const TAX_KEY = 'portfel.tax'
const CHOICE_KEY = 'portfel.account'
const TAX_DEFAULTS = { ikze: true, regime: 'ryczalt', rate: 0.12, income: 150000 }

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    return {}
  }
}
function write(key, v) {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {}
}

const savedTax = read(TAX_KEY)
export const taxOpts = reactive({
  ikze: typeof savedTax.ikze === 'boolean' ? savedTax.ikze : TAX_DEFAULTS.ikze,
  regime: savedTax.regime === 'skala' ? 'skala' : 'ryczalt',
  rate: RYCZALT_RATES.includes(savedTax.rate) ? savedTax.rate : TAX_DEFAULTS.rate,
  income: Number.isFinite(savedTax.income) && savedTax.income >= 0 ? savedTax.income : TAX_DEFAULTS.income,
})
watch(taxOpts, (v) => write(TAX_KEY, v))

const savedChoice = read(CHOICE_KEY)
export const accountChoice = reactive({
  structure: STRUCTURES.some((s) => s.key === savedChoice.structure) ? savedChoice.structure : null,
})
watch(accountChoice, (v) => write(CHOICE_KEY, v))

/** Налог в форме, которую понимает simulateStructure */
export const taxOf = (o = taxOpts) =>
  o.regime === 'ryczalt' ? { regime: 'ryczalt', rate: o.rate } : { regime: 'skala', income: Math.max(Number(o.income) || 0, 0) }

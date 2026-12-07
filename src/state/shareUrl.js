import { watch } from 'vue'
import { KEYS, MAX_YEARS, MODES } from '../model/portfolio.js'
import { RYCZALT_RATES, STRUCTURES } from '../data/accounts.js'
import { WRAPPERS, MAX_AGE } from '../model/retirement.js'
import { weights, mode, savedYears, retire, taxOpts, accountChoice } from './plan.js'

/*
 * План в адресе страницы: ?w=40-25-25-10-0-0&m=none&y=15&ikze=1&tax=r12&acc=superike&age=60&…
 * Шаг остаётся в #хэше. Адрес обновляется при каждом изменении (без новых записей в истории),
 * поэтому его можно просто скопировать. Неверные или отсутствующие параметры пропускаются —
 * для них остаются настройки из браузера.
 */
const HAIRCUTS = [0, 0.03, 0.06]
const num = (s) => (s != null && s !== '' && /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN)
const intIn = (s, lo, hi) => {
  const n = num(s)
  return Number.isInteger(n) && n >= lo && n <= hi ? n : null
}
// Целые поля пенсии: имя в адресе, поле, допустимый диапазон (как в форме)
const RETIRE_INTS = [
  ['age', 'age', 35, 80],
  ['start', 'start', 0, 1e8],
  ['yr', 'yearly', 0, 1e7],
  ['mo', 'monthly', 0, 1e6],
  ['to', 'targetAge', 50, MAX_AGE],
  ['zus', 'zus', 0, 1e5],
]

export function encodePlan() {
  const p = new URLSearchParams()
  p.set('w', KEYS.map((k) => Math.round((weights.value[k] || 0) * 100)).join('-'))
  p.set('m', mode.value)
  p.set('y', String(savedYears.value))
  p.set('ikze', taxOpts.ikze ? '1' : '0')
  p.set('tax', taxOpts.regime === 'ryczalt' ? 'r' + +(taxOpts.rate * 100).toFixed(1) : 's' + Math.round(taxOpts.income))
  if (accountChoice.structure) p.set('acc', accountChoice.structure)
  for (const [q, k] of RETIRE_INTS) p.set(q, String(retire[k]))
  p.set('za', String(retire.zusAge))
  p.set('wr', retire.wrapper)
  p.set('hc', String(Math.round(retire.haircut * 100)))
  // План снятия: p0 = частями сразу, p60 = частями с 60, c65 = закрыть в 65
  p.set('pi', (retire.ikeMode === 'close' ? 'c' : 'p') + retire.ikeAge)
  p.set('pz', (retire.ikzeMode === 'close' ? 'c' : 'p') + retire.ikzeAge)
  return p.toString()
}

/*
 * Открыт ли чужой план. Адрес всегда содержит текущий план, поэтому простое обновление страницы — не «открыт по ссылке».
 *  value — показать плашку: план из ссылки отличается от того, что было (сохранённого или плана по умолчанию);
 *  replaced — при этом в браузере были сохранённые настройки, и ссылка их заменила.
 */
export const openedFromLink = { value: false, replaced: false }
const STORAGE_KEYS = ['portfel.weights', 'portfel.mode', 'portfel.retire', 'portfel.tax', 'portfel.account']
function hasSavedPlan() {
  try {
    return STORAGE_KEYS.some((k) => localStorage.getItem(k) !== null)
  } catch {
    return false
  }
}

/** Применяет план из адреса. Возвращает true, если в адресе был план. */
export function applyPlanFromUrl(search = location.search) {
  const p = new URLSearchParams(search)
  if (!p.has('w')) return false
  const saved = hasSavedPlan()
  const before = encodePlan()
  applyParams(p)
  const changed = encodePlan() !== before
  openedFromLink.replaced = saved && changed
  openedFromLink.value = changed
  return true
}

function applyParams(p) {

  const w = (p.get('w') || '').split('-').map((s) => intIn(s, 0, 100))
  // Новый объект присваиваем, только если доли другие: иначе Vue сочтёт это изменением и запишет в хранилище
  const sameWeights = KEYS.every((k, i) => Math.round((weights.value[k] || 0) * 100) === w[i])
  if (w.length === KEYS.length && w.every((x) => x !== null) && w.reduce((a, b) => a + b, 0) === 100 && !sameWeights)
    weights.value = Object.fromEntries(KEYS.map((k, i) => [k, w[i] / 100]))
  if (MODES.some((m) => m.key === p.get('m'))) mode.value = p.get('m')
  const y = intIn(p.get('y'), 1, MAX_YEARS)
  if (y !== null) savedYears.value = y

  if (p.get('ikze') === '1' || p.get('ikze') === '0') taxOpts.ikze = p.get('ikze') === '1'
  const tax = p.get('tax') || ''
  const rate = num(tax.slice(1)) / 100
  if (tax[0] === 'r' && RYCZALT_RATES.some((r) => Math.abs(r - rate) < 1e-9)) {
    taxOpts.regime = 'ryczalt'
    taxOpts.rate = RYCZALT_RATES.find((r) => Math.abs(r - rate) < 1e-9)
  } else if (tax[0] === 's' && intIn(tax.slice(1), 0, 1e8) !== null) {
    taxOpts.regime = 'skala'
    taxOpts.income = intIn(tax.slice(1), 0, 1e8)
  }
  // Нет acc — значит, отправитель вариант не выбирал
  accountChoice.structure = STRUCTURES.some((s) => s.key === p.get('acc')) ? p.get('acc') : null

  for (const [q, k, lo, hi] of RETIRE_INTS) {
    const v = intIn(p.get(q), lo, hi)
    if (v !== null) retire[k] = v
  }
  const za = intIn(p.get('za'), 60, 65)
  if (za === 60 || za === 65) retire.zusAge = za
  if (WRAPPERS.some((x) => x.key === p.get('wr'))) retire.wrapper = p.get('wr')
  const hc = num(p.get('hc')) / 100
  if (HAIRCUTS.includes(hc)) retire.haircut = hc
  for (const [q, mode, age] of [['pi', 'ikeMode', 'ikeAge'], ['pz', 'ikzeMode', 'ikzeAge']]) {
    const m = /^([pc])(\d{1,3})$/.exec(p.get(q) || '')
    const a = m && intIn(m[2], 0, MAX_AGE)
    if (m && a !== null) {
      retire[mode] = m[1] === 'c' ? 'close' : 'parts'
      retire[age] = a
    }
  }
}

/** Держит адрес в соответствии с планом */
export function syncPlanToUrl() {
  const update = () => history.replaceState(history.state, '', `${location.pathname}?${encodePlan()}${location.hash}`)
  watch([weights, mode, savedYears, () => ({ ...taxOpts }), () => accountChoice.structure, () => ({ ...retire })], update, { deep: true })
  update()
}

/** Ссылка на план, открывающаяся на нужном шаге */
export const shareLink = (step = 'summary') => `${location.origin}${location.pathname}?${encodePlan()}#${step}`

import { reactive, ref, watch } from 'vue'
import { DEFAULT_WEIGHTS, DEFAULT_YEARS, MAX_YEARS, MODES, START_AMOUNT, YEARLY_AMOUNT } from '../model/portfolio.js'
export { taxOpts, accountChoice } from './accountChoice.js'

/*
 * Всё, что человек выбирает на шагах, — в одном месте: доли, режим ребалансировки, сколько лет копили,
 * параметры пенсии (+ налоги и счёт из accountChoice.js). Запоминается в браузере; shareUrl.js
 * кладёт то же самое в адрес страницы, чтобы планом можно было поделиться.
 */
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
function write(key, v) {
  try {
    localStorage.setItem(key, typeof v === 'string' ? v : JSON.stringify(v))
  } catch {}
}

// Целевые доли (сумма = 1)
const WEIGHTS_KEY = 'portfel.weights'
export function validWeights(w) {
  const keys = Object.keys(DEFAULT_WEIGHTS)
  // Новых активов в старом сохранении может не быть — считаем их нулём
  const full = w && Object.fromEntries(keys.map((k) => [k, w[k] ?? 0]))
  const ok = full && keys.every((k) => Number.isFinite(full[k]) && full[k] >= 0) && Math.abs(keys.reduce((s, k) => s + full[k], 0) - 1) < 1e-6
  return ok ? full : null
}
export const weights = ref(validWeights(read(WEIGHTS_KEY)) || { ...DEFAULT_WEIGHTS })
watch(weights, (v) => write(WEIGHTS_KEY, v))

// «Свой» набор долей: последний, который не совпадал ни с одним пресетом. Не стирается, пока пробуешь пресеты.
const CUSTOM_KEY = 'portfel.customWeights'
export const customWeights = ref(validWeights(read(CUSTOM_KEY)))
watch(customWeights, (v) => (v ? write(CUSTOM_KEY, v) : null))

// Режим ребалансировки
const MODE_KEY = 'portfel.mode'
let savedMode = null
try {
  savedMode = localStorage.getItem(MODE_KEY)
} catch {}
export const mode = ref(MODES.some((m) => m.key === savedMode) ? savedMode : 'none')
watch(mode, (v) => write(MODE_KEY, v))

// Параметры пенсии и сколько лет копили. При savedYears > 15 вся страница считается на длинной истории.
const RETIRE_KEY = 'portfel.retire'
// ikeMode/ikzeMode: 'parts' — снимать частями с ikeAge/ikzeAge, 'close' — закрыть целиком в этом возрасте (0 = в год выхода)
export const RETIRE_DEFAULTS = {
  age: 60,
  start: START_AMOUNT,
  yearly: YEARLY_AMOUNT,
  monthly: 4000,
  targetAge: 90,
  wrapper: 'ike',
  haircut: 0.03,
  zus: 0,
  zusAge: 65,
  ikeMode: 'parts',
  ikeAge: 0,
  ikzeMode: 'parts',
  ikzeAge: 65,
}
const savedRetire = read(RETIRE_KEY) || {}
const sy = Math.round(Number(savedRetire.savedYears))
export const savedYears = ref(Number.isFinite(sy) && sy >= 1 && sy <= MAX_YEARS ? sy : DEFAULT_YEARS)
export const retire = reactive({
  ...RETIRE_DEFAULTS,
  ...Object.fromEntries(Object.keys(RETIRE_DEFAULTS).filter((k) => k in savedRetire).map((k) => [k, savedRetire[k]])),
})
watch([retire, savedYears], ([v, y]) => write(RETIRE_KEY, { ...v, savedYears: y }))

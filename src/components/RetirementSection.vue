<script setup>
import { computed, reactive, ref, shallowRef, watch, watchEffect } from 'vue'
import EChart from './EChart.vue'
import { useTheme, baseChart, valueAxis } from '../composables/theme.js'
import { simulate, weightsLabel, START_AMOUNT, YEARLY_AMOUNT, MAX_YEARS, startYearOf } from '../model/portfolio.js'
import { MARKET } from '../data/market.js'
import { runRetirement, safeMonthly, splitContributions, HIST_YEARS, WRAPPERS, RULES, MAX_AGE, EDO_MARGIN } from '../model/retirement.js'
import { PRESETS } from '../data/presets.js'
import { SKALA, LIMITS_2027, STRUCTURES, TARIFF, skalaTax } from '../data/accounts.js'
import { simulateStructure } from '../model/accounts.js'
import { accountChoice, taxOpts, taxOf } from '../state/accountChoice.js'
import { retire } from '../state/plan.js'
import { retirementParams } from '../model/retirementParams.js'
import { CURRENT_RATE_GAP } from '../model/instruments.js'
import { pln, kpln, pct, monthLabel, yearsWord } from '../format.js'

const props = defineProps({ weights: Object, mode: String })
const savedYears = defineModel('savedYears', { type: Number, default: 15 })
// Итог блока для сводки шагов
const emit = defineEmits(['summary'])
const t = useTheme()

const MAX_SAVED = MAX_YEARS
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)))
const setSavedYears = (v) => (savedYears.value = clamp(v, 1, MAX_SAVED))

// Параметры пенсии — общее состояние плана (запоминается в браузере и попадает в ссылку)
const f = retire
const setNum = (key, v, lo, hi) => (f[key] = clamp(v, lo, hi))

// ---------- План снятия с IKE и IKZE ----------
const planOf = (x) => ({ ike: { mode: x.ikeMode, age: x.ikeAge }, ikze: { mode: x.ikzeMode, age: x.ikzeAge } })
// Возраст, с которого план реально действует (0 = в год выхода; IKZE частями — не раньше 65)
const ikeAt = (x = f) => Math.max(f.age, x.ikeAge || 0)
const ikzeAt = (x = f) => (x.ikzeMode === 'parts' ? Math.max(f.age, RULES.ikzeAge, x.ikzeAge || 0) : Math.max(f.age, x.ikzeAge || 0))
const PLAN_MAX_AGE = 75
const ageOptions = (from, first) => {
  const out = [{ v: 0, label: first }]
  for (let a = from + 1; a <= Math.max(from + 1, PLAN_MAX_AGE); a++) out.push({ v: a, label: String(a) })
  return out
}
const ikeOptions = computed(() =>
  ageOptions(f.age, f.ikeMode === 'close' ? `в год выхода (${f.age})` : `сразу, с ${f.age}`).map((o) => ({
    ...o,
    label: o.v ? (f.ikeMode === 'close' ? `в ${o.v}` : `с ${o.v}`) : o.label,
  })),
)
const ikzeOptions = computed(() => {
  if (f.ikzeMode === 'close') return ageOptions(f.age, `в год выхода (${f.age})`).map((o) => ({ ...o, label: o.v ? `в ${o.v}` : o.label }))
  const from = Math.max(f.age, RULES.ikzeAge)
  const out = []
  for (let a = from; a <= Math.max(from, PLAN_MAX_AGE); a++) out.push({ v: a, label: `с ${a}` })
  return out
})
function setPlanMode(acc, mode) {
  if (acc === 'ike') {
    f.ikeMode = mode
    f.ikeAge = mode === 'close' && f.age < RULES.ikeAge && canWait.value.ike ? RULES.ikeAge : 0
  } else {
    f.ikzeMode = mode
    f.ikzeAge = mode === 'close' ? 0 : RULES.ikzeAge
  }
}
// Значение для select: IKZE частями — не раньше 65 и не раньше выхода
const ikeHint = computed(() => {
  const a = ikeAt()
  const none = canWait.value.ike ? '' : 'других счетов нет — отложить выплаты не на что; '
  if (f.ikeMode === 'close')
    return a < RULES.ikeAge
      ? `zwrot в ${a}: 19% с прибыли; на этом инвестиции заканчиваются: дальше деньги на руках, без доходности, и их съедает инфляция`
      : `в ${a} без налога; на этом инвестиции заканчиваются: дальше деньги на руках, без доходности, и их съедает инфляция`
  if (a < RULES.ikeAge) return `${none}до ${RULES.ikeAge} каждая выплата — częściowy zwrot, 19% с прибыли; с ${RULES.ikeAge} без налога`
  return `${none}${a > f.age ? `до ${a} живёте на других счетах; ` : ''}выплаты без налога`
})
const ikzeHint = computed(() => {
  const a = ikzeAt()
  if (f.ikzeMode === 'close')
    return a < RULES.ikzeAge
      ? `zwrot в ${a}: вся сумма — доход по шкале PIT за год (0% до ${pln(SKALA.free)}, ${SKALA.low * 100}% до ${pln(SKALA.threshold)}, ${SKALA.high * 100}% выше); на этом инвестиции заканчиваются: дальше деньги на руках, без доходности, и их съедает инфляция`
      : `разом в ${a}: ${pct(TARIFF.ikzeExit)} со всей суммы; на этом инвестиции заканчиваются: дальше деньги на руках, без доходности, и их съедает инфляция`
  return `до ${a} не трогается (частями раньше ${RULES.ikzeAge} нельзя), потом ${pct(TARIFF.ikzeExit)} с каждой выплаты`
})
const ikzeSelectValue = computed(() => (f.ikzeMode === 'parts' ? ikzeAt() : f.ikzeAge > f.age ? f.ikzeAge : 0))
const ikeSelectValue = computed(() => (f.ikeAge > f.age ? f.ikeAge : 0))

const startYear = computed(() => startYearOf(savedYears.value))
const today = MARKET.months[MARKET.months.length - 1]
const hist = HIST_YEARS
const histSpan = `${hist[0].year}–${hist[hist.length - 1].year}`
const haircuts = [
  { key: 0, label: `Как в ${histSpan}` },
  { key: 0.03, label: 'Скромнее: акции −3 п.п.' },
  { key: 0.06, label: 'Плохо: акции −6 п.п.' },
]

// Структура, выбранная в блоке «Где держать»: тогда суммы по счетам точные, вопрос «Где лежат деньги» не нужен
const chosen = computed(() => STRUCTURES.find((x) => x.key === accountChoice.structure) || null)
const clearChoice = () => (accountChoice.structure = null)
const gapLabel = `${CURRENT_RATE_GAP >= 0 ? '+' : '−'}${Math.abs(CURRENT_RATE_GAP).toFixed(1).replace('.', ',')}%`

const split = computed(() => splitContributions(f.wrapper, f.start, f.yearly, savedYears.value))
const basis = computed(() => split.value.ike + split.value.ikze + split.value.taxable)

const paramsFor = (weights) =>
  retirementParams({ weights, mode: props.mode, inputs: f, savedYears: savedYears.value, structure: chosen.value, tax: taxOf(taxOpts) })

const params = computed(() => paramsFor(props.weights))
const res = computed(() => runRetirement(params.value, { detail: true }))
const safe = computed(() => safeMonthly(params.value))
const rate = computed(() => (f.monthly * 12) / params.value.capital)
// Как взносы легли по счетам (лимиты IKE и IKZE)
const splitNote = computed(() => {
  const s = split.value
  const parts = [
    s.ikze > 0 && `IKZE ${pln(s.ikze)}`,
    s.ike > 0 && `IKE ${pln(s.ike)}`,
    s.taxable > 0 && `обычный счёт ${pln(s.taxable)}`,
  ].filter(Boolean)
  const over = f.wrapper !== 'taxable' && s.taxable > 0 ? ' — не влезло в годовые лимиты' : ''
  return `Взносы: ${parts.join(', ')}${over}. Лимиты 2027: IKE ${pln(LIMITS_2027.ike)}, IKZE для JDG ${pln(LIMITS_2027.ikzeSelfEmployed)} в год.`
})
// Какие счета есть: из выбранной структуры или из приблизительного «Где лежат деньги»
const wraps = computed(() => {
  if (params.value.pots) {
    const types = new Set(params.value.pots.map((x) => x.type))
    return { ike: types.has('ike'), ikze: types.has('ikze'), taxable: types.has('taxable'), oki: types.has('oki'), gpw: params.value.pots.some((x) => x.venue === 'gpw') }
  }
  const sp = split.value
  return { ike: sp.ike > 0, ikze: sp.ikze > 0, taxable: sp.taxable > 0, oki: false, gpw: false }
})
// Есть ли на что жить, пока счёт не трогаем. Иначе откладывать выплаты бессмысленно — модель всё равно начнёт сразу.
const canWait = computed(() => {
  const w = wraps.value
  return {
    ike: w.taxable || w.oki || (w.ikze && f.age >= RULES.ikzeAge),
    ikze: w.ike || w.taxable || w.oki,
  }
})
// Если отложить нельзя — план «с возраста» сводится к «сразу»: сбрасываем, чтобы выбор, ссылка и таблица не врали
watch(
  canWait,
  (c) => {
    if (!c.ike && f.ikeAge !== 0) f.ikeAge = 0
    if (!c.ikze && (f.ikzeMode === 'close' ? f.ikzeAge !== 0 : f.ikzeAge !== RULES.ikzeAge)) f.ikzeAge = f.ikzeMode === 'close' ? 0 : RULES.ikzeAge
  },
  { immediate: true },
)
// Точные счета: сколько где лежит к пенсии
const potsNote = computed(() => {
  const pr = params.value
  if (!pr.pots) return ''
  const parts = pr.pots.map((x) => `${x.label} ${pln(x.value)}`)
  const extra = []
  if (pr.ikeOverflow > 1) extra.push(`${pln(pr.ikeOverflow)} взносов не влезли в лимит IKE ${pln(LIMITS_2027.ike)} в год и ушли на обычные счета`)
  if (pr.edoOverflow > 1) extra.push(`${pln(pr.edoOverflow)} EDO не влезли в лимит IKZE`)
  if (pr.refunds > 1) extra.push(`вычет IKZE ${pln(pr.refunds)} вложен вместе со взносами`)
  return `${parts.join(' · ')}.${extra.length ? ' ' + extra.join('; ') + '.' : ''}`
})
// Сколько сейчас лежит на IKZE и во что обошлось бы закрыть его досрочно одним годом
const ikzeNow = computed(() => {
  const pr = params.value
  const value = pr.pots
    ? pr.pots.filter((x) => x.type === 'ikze').reduce((a, x) => a + x.value, 0)
    : f.wrapper === 'ikze'
      ? (pr.capital * pr.split.ikze) / (pr.split.ike + pr.split.ikze + pr.split.taxable)
      : 0
  const tax = skalaTax(value)
  return { value, tax, rate: value > 0 ? tax / value : 0 }
})
const isEarly = computed(
  () => (wraps.value.ike && f.age < RULES.ikeAge) || (wraps.value.ikze && f.age < RULES.ikzeAge) || savedYears.value < RULES.minYears,
)
const worstEquityYear = Math.min(...hist.map((h) => h.r.sp500))

// Таблица пресетов тяжелее (подбор безопасной суммы для каждого) — пересчитываем с небольшой задержкой
const presetRows = shallowRef([])
const busy = ref(false)
let timer
watch(
  () => [JSON.stringify(f), JSON.stringify(props.weights), savedYears.value, props.mode, accountChoice.structure, JSON.stringify(taxOpts)],
  () => {
    busy.value = true
    clearTimeout(timer)
    timer = setTimeout(() => {
      presetRows.value = PRESETS.map((pr) => {
        const p = paramsFor(pr.weights)
        const r = runRetirement(p)
        return { ...pr, capital: p.capital, r, safe: safeMonthly(p) }
      })
      const base = paramsFor(props.weights)
      strategyRows.value = strategies().map((st) => {
        const p = { ...base, plan: planOf(st) }
        return { ...st, r: runRetirement(p), safe: safeMonthly(p) }
      })
      busy.value = false
    }, 120)
  },
  { immediate: true },
)
// ---------- Сравнение стратегий снятия: все разумные варианты для счетов, которые есть ----------
const strategyRows = shallowRef([])
const planKey = (x) => `${x.ikeMode}${x.ikeMode === 'close' || x.ikeAge > f.age ? Math.max(f.age, x.ikeAge) : 0}|${x.ikzeMode}${ikzeAt(x)}`
const ikePlanLabel = (x) => {
  const a = ikeAt(x)
  if (x.ikeMode === 'close') return a < RULES.ikeAge ? `закрыть в ${a} (19% с прибыли)` : `закрыть в ${a}, без налога`
  return a === f.age ? `частями сразу, с ${a}` : `частями с ${a}`
}
const ikzePlanLabel = (x) => {
  const a = ikzeAt(x)
  if (x.ikzeMode === 'close') return a < RULES.ikzeAge ? `закрыть в ${a} (PIT по шкале)` : `разом в ${a} (10%)`
  return `частями с ${a} (10%)`
}
function strategies() {
  const w = wraps.value
  if (!w.ike && !w.ikze) return []
  const ike = w.ike
    ? [{ ikeMode: 'parts', ikeAge: 0 }, ...(f.age < RULES.ikeAge && canWait.value.ike ? [{ ikeMode: 'parts', ikeAge: RULES.ikeAge }] : [])]
    : [{ ikeMode: f.ikeMode, ikeAge: f.ikeAge }]
  const ikze = w.ikze
    ? [
        { ikzeMode: 'parts', ikzeAge: RULES.ikzeAge },
        ...(f.age < RULES.ikzeAge ? [{ ikzeMode: 'close', ikzeAge: 0 }] : []),
        { ikzeMode: 'close', ikzeAge: f.age < RULES.ikzeAge ? RULES.ikzeAge : 0 },
      ]
    : [{ ikzeMode: f.ikzeMode, ikzeAge: f.ikzeAge }]
  const rows = ike.flatMap((a) => ikze.map((b) => ({ ...a, ...b })))
  // Свой вариант (например, другой возраст) — тоже в таблицу
  if (!rows.some((r) => planKey(r) === planKey(f))) rows.push({ ikeMode: f.ikeMode, ikeAge: f.ikeAge, ikzeMode: f.ikzeMode, ikzeAge: f.ikzeAge, own: true })
  return rows
}
const isPlan = (x) => planKey(x) === planKey(f)
function choosePlan(x) {
  f.ikeMode = x.ikeMode
  f.ikeAge = x.ikeAge
  f.ikzeMode = x.ikzeMode
  f.ikzeAge = x.ikzeAge
}
// Колонка счёта нужна, только если варианты по нему различаются
const varies = (fn) => new Set(strategyRows.value.map(fn)).size > 1
const showIke = computed(() => wraps.value.ike && varies(ikePlanLabel))
const showIkze = computed(() => wraps.value.ikze && varies(ikzePlanLabel))
const fixedNote = computed(() => {
  const r = strategyRows.value[0]
  if (!r) return ''
  const parts = []
  if (wraps.value.ike && !showIke.value) parts.push(`IKE: ${ikePlanLabel(r)}`)
  if (wraps.value.ikze && !showIkze.value) parts.push(`IKZE: ${ikzePlanLabel(r)}`)
  return parts.length ? `Во всех вариантах ${parts.join(', ')}.` : ''
})
const bestSafe = computed(() => Math.max(0, ...strategyRows.value.map((r) => r.safe)))

const isActive = (w) => Object.keys(w).every((k) => Math.abs((props.weights[k] || 0) - w[k]) < 1e-9)

// --- подписи ---
const horizon = computed(() => MAX_AGE - f.age)
const untilAge = (lasted) => (lasted >= horizon.value - 1e-9 ? `${MAX_AGE}+` : String(Math.floor(f.age + lasted)))
const lastFor = (lasted) =>
  lasted >= horizon.value - 1e-9 ? `больше ${horizon.value} ${yearsWord(horizon.value)}` : `${Math.floor(lasted)} ${yearsWord(lasted)}`
watchEffect(() =>
  emit('summary', {
    age: f.age,
    monthly: f.monthly,
    targetAge: params.value.targetAge,
    capital: params.value.capital,
    success: res.value.success,
    safe: safe.value,
    p50Age: untilAge(res.value.p50),
  }),
)

// --- ранний выход: что происходит со счетами ---
const early = computed(() => {
  const items = []
  const ok = savedYears.value >= RULES.minYears
  const w = wraps.value
  if (!ok && (w.ike || w.ikze))
    items.push({
      bad: true,
      text: `Взносы были только в ${savedYears.value} ${yearsWord(savedYears.value)} — меньше ${RULES.minYears} календарных лет. Льготы IKE и IKZE не действуют ни в каком возрасте: любая выплата считается досрочным возвратом (zwrot) с налогом, а IKZE можно только закрыть целиком.`,
    })
  if (w.ike && f.age < RULES.ikeAge)
    items.push({
      bad: true,
      text: `IKE до ${RULES.ikeAge} лет (ещё ${RULES.ikeAge - f.age} ${yearsWord(RULES.ikeAge - f.age)}): деньги можно забрать как zwrot, в том числе частями (częściowy zwrot) — налог Белки 19% с прибыли в каждой выплате. С ${RULES.ikeAgeEarly} лет без налога, если у вас уже есть право на пенсию (например, по стажу); модель этого не учитывает.`,
    })
  if (w.ikze && f.age < RULES.ikzeAge)
    items.push({
      bad: true,
      text: `IKZE до ${RULES.ikzeAge} лет частями не снять: досрочно можно только закрыть счёт целиком (zwrot). Вся сумма за один год идёт в доход по шкале PIT — даже у JDG на ryczałcie: 0% до ${pln(SKALA.free)}, ${SKALA.low * 100}% до ${pln(SKALA.threshold)}, ${SKALA.high * 100}% выше. Сейчас на IKZE ${pln(ikzeNow.value.value)} — закрыть его сегодня стоило бы ${pln(ikzeNow.value.tax)} налога (${pct(ikzeNow.value.rate)}), а после ${RULES.ikzeAge} — ${pct(TARIFF.ikzeExit)}. ${f.ikzeMode === 'parts' ? ` По вашему плану модель живёт до ${ikzeAt()} на остальных счетах и не трогает IKZE, а если их не хватает — закрывает IKZE целиком.` : ''}`,
    })
  if (w.ikze && f.ikzeMode === 'close')
    items.push({
      bad: ikzeAt() < RULES.ikzeAge,
      text: `По вашему плану IKZE закрывается целиком в ${ikzeAt()} лет${ikzeAt() < RULES.ikzeAge ? ' — вся сумма идёт в PIT по шкале за этот год' : ` — ${pct(TARIFF.ikzeExit)} со всей суммы`}: в среднем по сценариям около ${pln(res.value.closeTax.ikze)} налога в сегодняшних злотых. На этом инвестиции заканчиваются: дальше деньги на руках, без доходности, и тратятся, пока их съедает инфляция.`,
    })
  if (w.ike && f.ikeMode === 'close')
    items.push({
      text: `По вашему плану IKE закрывается целиком в ${ikeAt()} лет${ikeAt() < RULES.ikeAge ? ` — zwrot, 19% с прибыли: в среднем около ${pln(res.value.closeTax.ike)}` : ' — без налога'}. На этом инвестиции заканчиваются: дальше деньги на руках, без доходности, и тратятся, пока их съедает инфляция.`,
    })
  if (w.ike && res.value.ikeForcedShare > 0.005)
    items.push({
      bad: true,
      text: `Других денег не хватило до ${ikeAt()} в ${pct(res.value.ikeForcedShare)} сценариев — IKE пришлось начать раньше плана (обычно в ${res.value.ikeForcedAge} лет)${res.value.ikeForcedAge < RULES.ikeAge ? `, с налогом 19% с прибыли до ${RULES.ikeAge}` : ''}.`,
    })
  if (w.ikze && f.age < RULES.ikzeAge && res.value.zwrotShare > 0.005)
    items.push({
      bad: true,
      text: `Остальных счетов не хватило до ${RULES.ikzeAge} в ${pct(res.value.zwrotShare)} сценариев — IKZE пришлось закрыть досрочно (обычно в ${res.value.zwrotAge} лет): вся сумма — в PIT по шкале, а дальше это деньги на руках без доходности.`,
    })
  else if (w.ikze && f.age < RULES.ikzeAge && f.ikzeMode === 'parts')
    items.push({
      text: `При этих тратах остальных счетов хватает до ${RULES.ikzeAge} во всех сценариях: IKZE досрочно не закрывается, и с него берутся только ${pct(TARIFF.ikzeExit)} после ${RULES.ikzeAge}. Цена — ${RULES.ikzeAge - f.age} ${yearsWord(RULES.ikzeAge - f.age)} деньги идут только с других счетов, и они тают быстрее.`,
    })
  if (w.ikze && f.age >= RULES.ikzeAge && ok)
    items.push({ text: `IKZE после ${RULES.ikzeAge}: разом или частями, 10% ryczałt с каждой выплаты (со всей суммы, не только с прибыли).` })
  if (w.ike && f.age >= RULES.ikeAge && ok) items.push({ text: `IKE после ${RULES.ikeAge}: выплаты без налога, разом или частями.` })
  if (w.taxable)
    items.push({
      text: `${params.value.pots && (w.ike || w.ikze) ? 'Обычные счета (то, что не влезло в IKE/IKZE)' : 'Обычный счёт'}: возраст не важен, но с прибыли в каждой продаже — 19% налога Белки, всю жизнь.`,
    })
  if (w.oki)
    items.push({
      text: `OKI: при выплатах налога нет, но каждый год ${pct(TARIFF.oki.rate)} со стоимости облигаций сверх ${pln(LIMITS_2027.okiSavings)} (с 2028 года ставка — 19% от ставки NBP).`,
    })
  if (w.gpw)
    items.push({
      text: `PKO Super IKE: только ETF с GPW. MSCI World и золото — PZU ETF с хеджем злотого (TER 0,6% и 0,4%), поэтому в кризис их не поддерживает падение злотого; MSCI Europe на GPW нет — эта доля считается как MSCI World. Плюс ${pln(TARIFF.superIke.fixedYear)} в год и ${pct(TARIFF.superIke.edoPctYear)} от облигаций.`,
    })
  if (f.age < f.zusAge)
    items.push({
      text: `Пенсия ZUS — с ${f.zusAge} лет (по закону женщины с 60, мужчины с 65). До этого всё — из портфеля${f.zus > 0 ? `, после — портфель доплачивает разницу до ${pln(f.monthly)}` : ''}.`,
    })
  if (f.age < RULES.ikzeAge && res.value.taxEarly > 1)
    items.push({
      text: `Налоги на досрочные выплаты до ${RULES.ikzeAge} лет в среднем по сценариям: около ${pln(res.value.taxEarly)} в сегодняшних злотых.`,
    })
  return items
})

// --- график ---
const option = computed(() => {
  void t.version
  const base = baseChart(t)
  const bands = res.value.bands
  const ages = bands.map((_, i) => String(f.age + i))
  const lo = bands.map((b) => Math.round(b.p10))
  const spread = bands.map((b) => Math.round(b.p90 - b.p10))
  const mid = bands.map((b) => Math.round(b.p50))
  const marks = [{ xAxis: String(params.value.targetAge), label: { formatter: `цель ${params.value.targetAge}` } }]
  if (wraps.value.ike && f.age < RULES.ikeAge) marks.push({ xAxis: String(RULES.ikeAge), label: { formatter: 'IKE без налога' } })
  if (wraps.value.ikze && f.age < RULES.ikzeAge) marks.push({ xAxis: String(RULES.ikzeAge), label: { formatter: 'IKZE 10%' } })
  return {
    ...base,
    grid: { ...base.grid, top: 28 },
    tooltip: {
      ...base.tooltip,
      formatter: (ps) => {
        const i = ps[0].dataIndex
        const b = bands[i]
        const row = (l, v) => `<div style="display:flex;justify-content:space-between;gap:16px"><span>${l}</span><b>${pln(v)}</b></div>`
        return `<div style="min-width:220px"><div style="margin-bottom:4px">${ages[i]} лет · в сегодняшних злотых</div>${row('Удачный (9 из 10 хуже)', b.p90)}${row('Средний', b.p50)}${row('Плохой (1 из 10)', b.p10)}</div>`
      },
    },
    xAxis: {
      type: 'category',
      data: ages,
      boundaryGap: false,
      axisLine: { lineStyle: { color: t.axis } },
      axisTick: { show: false },
      axisLabel: { color: t['text-2'], interval: (i, v) => Number(v) % 5 === 0 },
    },
    yAxis: valueAxis(t, (v) => kpln(v)),
    series: [
      { name: 'p10', type: 'line', stack: 'band', symbol: 'none', lineStyle: { opacity: 0 }, data: lo, silent: true },
      {
        name: 'Разброс',
        type: 'line',
        stack: 'band',
        symbol: 'none',
        lineStyle: { opacity: 0 },
        areaStyle: { color: t['series-1'], opacity: 0.18 },
        data: spread,
        silent: true,
      },
      {
        name: 'Средний',
        type: 'line',
        symbol: 'none',
        lineStyle: { color: t['series-1'], width: 2 },
        data: mid,
        markLine: {
          symbol: 'none',
          silent: true,
          lineStyle: { color: t['text-2'], type: [3, 4], width: 1 },
          label: { color: t['text-2'], fontSize: 11, position: 'insideEndTop' },
          data: marks,
        },
      },
    ],
  }
})
</script>

<template>
  <div class="card">
    <div class="form">
      <label class="fld">
        <span class="small muted">Возраст, когда начинаете снимать</span>
        <span class="in"><input type="number" min="35" max="80" :value="f.age" @change="setNum('age', $event.target.value, 35, 80)" /> лет</span>
      </label>
      <label class="fld">
        <span class="small muted">Сколько лет копите</span>
        <span class="in">
          <input type="range" min="1" :max="MAX_SAVED" :value="savedYears" @change="setSavedYears($event.target.value)" />
          <b class="num">{{ savedYears }}</b>
        </span>
        <span class="small muted">
          с января {{ startYear }}<template v-if="savedYears < RULES.minYears">; меньше {{ RULES.minYears }} лет — льготы IKE/IKZE не действуют</template>;
          то же значение, что на шаге «Портфель»
        </span>
      </label>
      <div class="fld">
        <span class="small muted">Взносы — задаются на шаге <a href="#portfolio">«Портфель»</a></span>
        <span><b>{{ pln(f.start) }}</b> на старте, затем по <b>{{ pln(f.yearly) }}</b> каждый январь (≈ {{ pln(f.yearly / 12) }} в месяц)</span>
      </div>
      <label class="fld">
        <span class="small muted">Снимать в месяц, в сегодняшних злотых</span>
        <span class="in"><input type="number" min="0" step="100" :value="f.monthly" @change="setNum('monthly', $event.target.value, 0, 1e6)" /> zł</span>
        <span class="small muted">каждый год сумма растёт вместе с инфляцией</span>
      </label>
      <label class="fld">
        <span class="small muted">Должно хватить до возраста</span>
        <span class="in"><input type="number" min="50" :max="MAX_AGE" :value="f.targetAge" @change="setNum('targetAge', $event.target.value, 50, MAX_AGE)" /> лет</span>
        <span class="small muted">в 60 лет мужчинам в среднем остаётся ещё 20 лет, женщинам — 24,7 (GUS 2025); половина живёт дольше</span>
      </label>
      <div v-if="chosen" class="fld wide">
        <span class="small muted">Где лежат деньги — выбрано в блоке <a href="#accounts">«Где держать»</a></span>
        <span class="chosen-name"
          ><b>{{ chosen.name }}</b> <button type="button" class="link-btn" @click="clearChoice">указать приблизительно</button></span
        >
        <span class="small muted">{{ potsNote }} Накопление — как там: взносы по долям без продаж, с комиссиями, сборами и вычетом IKZE.</span>
      </div>
      <div v-else class="fld">
        <span class="small muted">Где лежат деньги</span>
        <div class="seg" role="radiogroup" aria-label="Счёт">
          <button v-for="w in WRAPPERS" :key="w.key" type="button" role="radio" :aria-checked="f.wrapper === w.key" :class="{ active: f.wrapper === w.key }" @click="f.wrapper = w.key">{{ w.label }}</button>
        </div>
        <span class="small muted">{{ splitNote }}</span>
        <span class="in">
          <select aria-label="Точная структура счетов" value="" @change="accountChoice.structure = $event.target.value || null">
            <option value="">Точнее: вариант из «Где держать»…</option>
            <option v-for="s in STRUCTURES" :key="s.key" :value="s.key">{{ s.name }}</option>
          </select>
        </span>
      </div>
      <div v-if="wraps.ike || wraps.ikze" class="fld wide">
        <span class="small muted">Когда снимать со счетов<template v-if="strategyRows.length > 1"> — сравнение всех вариантов в таблице ниже</template></span>
        <div class="plan-rows">
          <div v-if="wraps.ike" class="plan-row">
            <b class="plan-acc">IKE</b>
            <div class="seg" role="radiogroup" aria-label="IKE: как снимать">
              <button type="button" role="radio" :aria-checked="f.ikeMode === 'parts'" :class="{ active: f.ikeMode === 'parts' }" @click="setPlanMode('ike', 'parts')">Частями</button>
              <button type="button" role="radio" :aria-checked="f.ikeMode === 'close'" :class="{ active: f.ikeMode === 'close' }" @click="setPlanMode('ike', 'close')">Закрыть целиком</button>
            </div>
            <select v-if="canWait.ike" :value="ikeSelectValue" aria-label="IKE: возраст" @change="f.ikeAge = Number($event.target.value)">
              <option v-for="o in ikeOptions" :key="o.v" :value="o.v">{{ o.label }}</option>
            </select>
            <span v-else class="plan-fixed">{{ f.ikeMode === 'close' ? `в год выхода (${f.age})` : `сразу, с ${f.age}` }}</span>
            <span class="small muted plan-hint">{{ ikeHint }}</span>
          </div>
          <div v-if="wraps.ikze" class="plan-row">
            <b class="plan-acc">IKZE</b>
            <div class="seg" role="radiogroup" aria-label="IKZE: как снимать">
              <button type="button" role="radio" :aria-checked="f.ikzeMode === 'parts'" :class="{ active: f.ikzeMode === 'parts' }" @click="setPlanMode('ikze', 'parts')">Частями</button>
              <button type="button" role="radio" :aria-checked="f.ikzeMode === 'close'" :class="{ active: f.ikzeMode === 'close' }" @click="setPlanMode('ikze', 'close')">Закрыть целиком</button>
            </div>
            <select v-if="canWait.ikze" :value="ikzeSelectValue" aria-label="IKZE: возраст" @change="f.ikzeAge = Number($event.target.value)">
              <option v-for="o in ikzeOptions" :key="o.v" :value="o.v">{{ o.label }}</option>
            </select>
            <span v-else class="plan-fixed">{{ f.ikzeMode === 'close' ? `в год выхода (${f.age})` : `с ${ikzeAt()}` }}</span>
            <span class="small muted plan-hint">{{ ikzeHint }}</span>
          </div>
        </div>
      </div>
      <div class="fld">
        <span class="small muted">Будущие доходности</span>
        <div class="seg" role="radiogroup" aria-label="Ожидания от акций">
          <button v-for="h in haircuts" :key="h.key" type="button" role="radio" :aria-checked="f.haircut === h.key" :class="{ active: f.haircut === h.key }" @click="f.haircut = h.key">{{ h.label }}</button>
        </div>
      </div>
      <label class="fld">
        <span class="small muted">Пенсия ZUS на руки, в сегодняшних злотых</span>
        <span class="in">
          <input type="number" min="0" step="100" :value="f.zus" @change="setNum('zus', $event.target.value, 0, 1e5)" /> zł с
          <select v-model.number="f.zusAge" aria-label="Возраст начала пенсии ZUS">
            <option :value="60">60</option>
            <option :value="65">65</option>
          </select>
          лет
        </span>
      </label>
    </div>
  </div>

  <div class="kpis-r">
    <div class="card kpi">
      <span class="small muted">Капитал к пенсии</span>
      <b class="big">{{ pln(params.capital) }}</b>
      <span class="small muted">{{ weightsLabel(weights) }} · вложено {{ pln(params.contributed ?? params.basis) }}</span>
    </div>
    <div class="card kpi">
      <span class="small muted">Снимаете в первый год</span>
      <b class="big">{{ pct(rate) }}</b>
      <span class="small muted">капитала; «правило 4%» — ориентир для 30 лет</span>
    </div>
    <div class="card kpi">
      <span class="small muted">Хватит — средний сценарий</span>
      <b class="big">до {{ untilAge(res.p50) }}</b>
      <span class="small muted">{{ lastFor(res.p50) }}</span>
    </div>
    <div class="card kpi">
      <span class="small muted">Плохой сценарий (1 из 10)</span>
      <b class="big" :class="res.p10 < params.targetAge - f.age ? 'neg' : ''">до {{ untilAge(res.p10) }}</b>
      <span class="small muted">{{ lastFor(res.p10) }}</span>
    </div>
    <div class="card kpi">
      <span class="small muted">Шанс, что хватит до {{ params.targetAge }}</span>
      <b class="big" :class="res.success < 0.8 ? 'neg' : 'pos'">{{ Math.round(res.success * 100) }}%</b>
      <span class="small muted">из {{ 1000 }} сценариев будущего</span>
    </div>
    <div class="card kpi">
      <span class="small muted">Безопасно снимать</span>
      <b class="big">{{ pln(safe) }}</b>
      <span class="small muted">в месяц: хватит до {{ params.targetAge }} в 9 сценариях из 10</span>
    </div>
  </div>

  <div class="grid-2" style="margin-top: 16px">
    <div class="card">
      <div class="chart-title">
        <h3>Сколько остаётся, в сегодняшних злотых</h3>
        <div class="legend">
          <span><i class="line-key" style="border-color: var(--series-1)" />средний сценарий</span>
          <span><i class="swatch band" />от плохого (1 из 10) до удачного (9 из 10)</span>
        </div>
      </div>
      <EChart :option="option" :height="300" label="Остаток пенсионного капитала по возрасту: средний, плохой и удачный сценарии" />
    </div>
    <div class="card small notes">
      <h3>{{ isEarly ? 'Ранний выход: что будет со счетами' : 'Налоги и счета при выплатах' }}</h3>
      <ul>
        <li v-for="(it, i) in early" :key="i" :class="{ warn: it.bad }">{{ it.text }}</li>
        <li v-if="res.taxShare > 0.001">Всего на налоги уходит около {{ pct(res.taxShare) }} снятых денег.</li>
        <li v-if="res.costShare > 0.001">На сборы за счета, налог OKI и комиссии при продаже — ещё около {{ pct(res.costShare) }}.</li>
      </ul>
    </div>
  </div>

  <div v-if="strategyRows.length > 1" class="card" style="margin-top: 16px">
    <div class="chart-title">
      <h3>Как снимать со счетов: все варианты</h3>
      <span class="small muted">{{ busy ? 'считаю…' : `доли ${weightsLabel(weights)}, траты ${pln(f.monthly)} в месяц` }}</span>
    </div>
    <div class="table-scroll">
      <table>
        <thead>
          <tr>
            <th v-if="showIke">IKE</th>
            <th v-if="showIkze">IKZE</th>
            <th>Шанс до {{ params.targetAge }}</th>
            <th>Безопасно в месяц</th>
            <th>Налоги</th>
            <th>Отступления</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, i) in strategyRows" :key="i" :class="{ active: isPlan(r) }">
            <td v-if="showIke" class="name">{{ ikePlanLabel(r) }}</td>
            <td v-if="showIkze" class="name">{{ ikzePlanLabel(r) }}</td>
            <td :class="r.r.success < 0.8 ? 'neg' : 'pos'">{{ Math.round(r.r.success * 100) }}%</td>
            <td>
              {{ pln(r.safe) }}<span v-if="r.safe >= bestSafe - 0.5 && strategyRows.length > 1" class="small pos"> · лучший</span>
            </td>
            <td>{{ pct(r.r.taxShare) }}</td>
            <td class="small">
              <template v-if="r.r.ikeForcedShare > 0.005">IKE раньше: {{ Math.round(r.r.ikeForcedShare * 100) }}%<br /></template>
              <template v-if="r.r.zwrotShare > 0.005">IKZE zwrot: {{ Math.round(r.r.zwrotShare * 100) }}%</template>
              <span v-if="r.r.ikeForcedShare <= 0.005 && r.r.zwrotShare <= 0.005" class="muted">нет</span>
            </td>
            <td>
              <span v-if="isPlan(r)" class="small muted">выбрано</span>
              <button v-else type="button" class="link-btn" @click="choosePlan(r)">Выбрать</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="small muted" style="margin-top: 10px">
      {{ fixedNote }} «Налоги» — доля снятых денег, ушедшая на налоги за всю пенсию. «Отступления» — в скольких сценариях других денег не
      хватило и модели пришлось взять со счёта раньше плана (IKE — начать раньше, IKZE — закрыть до 65 с PIT по шкале).
    </p>
  </div>

  <div class="card" style="margin-top: 16px">
    <div class="chart-title">
      <h3>Те же условия для всех пресетов</h3>
      <span v-if="busy" class="small muted">считаю…</span>
    </div>
    <div class="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Пресет</th>
            <th>Капитал к пенсии</th>
            <th>Хватит: средний</th>
            <th>Плохой (1 из 10)</th>
            <th>Шанс до {{ params.targetAge }}</th>
            <th>Безопасно в месяц</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in presetRows" :key="r.key" :class="{ active: isActive(r.weights) }">
            <td class="name">{{ r.name }}<span class="muted small">{{ weightsLabel(r.weights) }}</span></td>
            <td>{{ pln(r.capital) }}</td>
            <td>до {{ untilAge(r.r.p50) }}</td>
            <td :class="r.r.p10 < params.targetAge - f.age ? 'neg' : ''">до {{ untilAge(r.r.p10) }}</td>
            <td :class="r.r.success < 0.8 ? 'neg' : 'pos'">{{ Math.round(r.r.success * 100) }}%</td>
            <td>{{ pln(r.safe) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="small muted" style="margin-top: 10px">
      Большой капитал ещё не значит, что денег хватит дольше: у рискованных пресетов шире разброс, и плохой сценарий
      в начале пенсии (риск последовательности доходностей) бьёт сильнее, потому что продавать приходится на дне.
    </p>
    <p class="small warn-note">
      <b>⚠ Будущее собрано из {{ histSpan }}.</b> В выборке есть обвалы 2002 и 2008 годов, рост золота и укрепление
      злотого 2004–2008. Худший год акций США в злотых — {{ pct(worstEquityYear, true) }}, а не −37%, как в 2008 году в долларах:
      тогда падение смягчил ослабевший злотый. Если злотый в следующий кризис не ослабнет, удар будет сильнее —
      это видно в <a href="#stress">стресс-тесте</a>. <span class="tip" title="До 2009–2010 вместо выбранных ETF взяты похожие фонды с более долгой историей: SPY (акции США), EFA (акции мира), IEV (акции Европы), WIG (акции Польши). EDO выпускают с октября 2004 — 2002–2004 посчитаны по модели EDO с маржой первой серии EDO1014.">Годы до 2010 посчитаны по данным похожих фондов.</span>
    </p>
  </div>

  <p class="small muted method">
    Как считается: пенсия начинается сегодня ({{ monthLabel(today) }}) с капиталом, который получился бы при выбранных долях и
    <template v-if="chosen">структуре счетов «{{ chosen.name }}»</template><template v-else>режиме ребалансировки</template> за последние {{ savedYears }} {{ yearsWord(savedYears) }} накоплений. Будущее неизвестно, поэтому каждый
    будущий год — случайный реальный год {{ histSpan }} целиком: доходности всех
    активов в злотых и инфляция того же года; 1000 таких сценариев. Деньги снимаются раз в год в начале года, после
    этого каждый счёт возвращается к своим долям. EDO в будущем — инфляция прошлого года + маржа {{ pct(EDO_MARGIN) }}.
    <template v-if="chosen">
      Каждый счёт живёт со своими ETF (на GPW — PZU ETF с хеджем, у зарубежного брокера — IWDA, CSPX, IGLN), сборами,
      налогом OKI и комиссией при продаже; деньги снимаются со всех счетов пропорционально, кроме IKZE до 65 лет. Хедж
      в будущем приносит сегодняшнюю разницу ставок PLN − USD ({{ gapLabel }} годовых), а не ту, что была в выпавшем
      году: иначе 2002–2004 с разницей +4,5…7% дарили бы хеджированным ETF лишнюю доходность. Не учтена только
      комиссия досрочного выкупа EDO вне IKE.
    </template>
    <template v-else>
      Не учтены комиссии брокера и фондов, досрочный выкуп EDO, плата за счёт, налог OKI; вычет IKZE при взносах не
      добавлен к капиталу — для точного расчёта выберите вариант в блоке «Где держать».
    </template> Годы будущего не зависят от того, сколько лет вы копили: срок накоплений меняет только капитал. «Скромнее» и «плохо» снижают доходность акций каждого года.
  </p>
</template>

<style scoped>
.form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
  gap: 14px 20px;
}
.fld {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.in {
  display: flex;
  align-items: center;
  gap: 6px;
}
.in input[type='number'],
.in select {
  width: 96px;
  font: inherit;
  font-variant-numeric: tabular-nums;
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
}
.in select {
  width: auto;
  max-width: 100%;
  min-width: 0;
}
.in input[type='range'] {
  flex: 1;
  accent-color: var(--series-1);
}
.plan-rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.plan-row {
  display: grid;
  grid-template-columns: 48px auto auto minmax(0, 1fr);
  align-items: center;
  gap: 6px 10px;
}
.plan-fixed {
  font-size: 14px;
  white-space: nowrap;
}
.plan-hint {
  min-width: 0;
}
@media (max-width: 720px) {
  .plan-row {
    grid-template-columns: 48px 1fr;
  }
  .plan-row .plan-hint {
    grid-column: 1 / -1;
  }
}
.seg {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 3px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  align-self: flex-start;
}
.seg button {
  border: 0;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 13px;
  padding: 4px 10px;
  border-radius: 7px;
  cursor: pointer;
}
.seg button.active {
  background: var(--surface);
  color: var(--text);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}
.seg button:focus-visible {
  outline: 2px solid var(--series-1);
}
.kpis-r {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
  gap: 12px;
  margin-top: 16px;
}
.kpi {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 16px;
}
.big {
  font-size: 22px;
  letter-spacing: -0.01em;
}
.band {
  background: var(--series-1);
  opacity: 0.3;
}
.notes ul {
  margin: 8px 0 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.notes li.warn {
  color: var(--text);
}
.notes li.warn::marker {
  content: '⚠ ';
  color: var(--bad-text);
}
tr.active td {
  font-weight: 600;
}
td.name {
  white-space: normal;
  min-width: 130px;
}
td.name span {
  display: block;
  font-weight: 400;
}
.warn-note {
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--surface-2);
}
.method {
  margin-top: 12px;
  max-width: 860px;
}
.fld.wide {
  grid-column: 1 / -1;
}
.chosen-name {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
}
.link-btn {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  font-size: 13px;
  color: var(--text-2);
  text-decoration: underline;
  cursor: pointer;
}
</style>

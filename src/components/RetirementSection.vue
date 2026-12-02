<script setup>
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import EChart from './EChart.vue'
import { useTheme, baseChart, valueAxis } from '../composables/theme.js'
import { simulate, weightsLabel, START_AMOUNT, YEARLY_AMOUNT, CONTRIBUTION_IDX } from '../model/portfolio.js'
import { runRetirement, safeMonthly, splitContributions, WRAPPERS, RULES, MAX_AGE, HIST_YEARS, EDO_MARGIN } from '../model/retirement.js'
import { PRESETS } from '../data/presets.js'
import { SKALA, LIMITS_2027 } from '../data/accounts.js'
import { pln, kpln, pct, monthLabel } from '../format.js'

const props = defineProps({ weights: Object, mode: String })
const t = useTheme()

const HAIRCUTS = [
  { key: 0, label: 'Как в 2012–2025' },
  { key: 0.03, label: 'Скромнее: акции −3 п.п.' },
  { key: 0.06, label: 'Плохо: акции −6 п.п.' },
]
const MAX_SAVED = CONTRIBUTION_IDX.length

// Параметры запоминаются в браузере (только удобство)
const KEY = 'portfel.retire'
const DEFAULTS = { age: 60, savedYears: MAX_SAVED, start: START_AMOUNT, yearly: YEARLY_AMOUNT, monthly: 4000, targetAge: 90, wrapper: 'ike', haircut: 0.03, zus: 0, zusAge: 65 }
let saved = {}
try {
  saved = JSON.parse(localStorage.getItem(KEY)) || {}
} catch {}
const f = reactive({ ...DEFAULTS, ...saved })
watch(f, (v) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {}
})
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)))
const setNum = (key, v, lo, hi) => (f[key] = clamp(v, lo, hi))

const startYear = computed(() => Number(simulate().months[CONTRIBUTION_IDX[MAX_SAVED - f.savedYears]].slice(0, 4)) + 1)
const today = computed(() => {
  const m = simulate().months
  return m[m.length - 1]
})

const split = computed(() => splitContributions(f.wrapper, f.start, f.yearly, f.savedYears))
const basis = computed(() => split.value.ike + split.value.ikze + split.value.taxable)

function paramsFor(weights) {
  const s = simulate(weights, props.mode, { startYears: f.savedYears, start: f.start, yearly: f.yearly })
  return {
    capital: s.total[s.total.length - 1],
    basis: basis.value,
    split: split.value,
    weights: s.weights,
    monthly: f.monthly,
    age: f.age,
    targetAge: Math.max(f.targetAge, f.age + 1),
    haircut: f.haircut,
    zus: f.zus,
    zusAge: f.zusAge,
    savedYears: f.savedYears,
  }
}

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
const isEarly = computed(
  () => (f.wrapper !== 'taxable' && f.age < RULES.ikeAge) || (f.wrapper === 'ikze' && f.age < RULES.ikzeAge) || f.savedYears < RULES.minYears,
)
const worstEquityYear = Math.min(...HIST_YEARS.map((h) => h.r.sp500))

// Таблица пресетов тяжелее (подбор безопасной суммы для каждого) — пересчитываем с небольшой задержкой
const presetRows = shallowRef([])
const busy = ref(false)
let timer
watch(
  () => [JSON.stringify(f), props.mode],
  () => {
    busy.value = true
    clearTimeout(timer)
    timer = setTimeout(() => {
      presetRows.value = PRESETS.map((pr) => {
        const p = paramsFor(pr.weights)
        const r = runRetirement(p)
        return { ...pr, capital: p.capital, r, safe: safeMonthly(p) }
      })
      busy.value = false
    }, 120)
  },
  { immediate: true },
)
const isActive = (w) => Object.keys(w).every((k) => Math.abs((props.weights[k] || 0) - w[k]) < 1e-9)

// --- подписи ---
function yearsWord(n) {
  const a = Math.abs(Math.floor(n)) % 100
  const b = a % 10
  if (a > 10 && a < 20) return 'лет'
  if (b === 1) return 'год'
  if (b >= 2 && b <= 4) return 'года'
  return 'лет'
}
const horizon = computed(() => MAX_AGE - f.age)
const untilAge = (lasted) => (lasted >= horizon.value - 1e-9 ? `${MAX_AGE}+` : String(Math.floor(f.age + lasted)))
const lastFor = (lasted) =>
  lasted >= horizon.value - 1e-9 ? `больше ${horizon.value} ${yearsWord(horizon.value)}` : `${Math.floor(lasted)} ${yearsWord(lasted)}`

// --- ранний выход: что происходит со счетами ---
const early = computed(() => {
  const items = []
  const ok = f.savedYears >= RULES.minYears
  if (!ok && f.wrapper !== 'taxable')
    items.push({
      bad: true,
      text: `Взносы были только в ${f.savedYears} ${yearsWord(f.savedYears)} — меньше ${RULES.minYears} календарных лет. Льготы IKE и IKZE не действуют ни в каком возрасте: любая выплата считается досрочным возвратом (zwrot) с налогом.`,
    })
  if (f.wrapper !== 'taxable' && f.age < RULES.ikeAge)
    items.push({
      bad: true,
      text: `IKE до ${RULES.ikeAge} лет (ещё ${RULES.ikeAge - f.age} ${yearsWord(RULES.ikeAge - f.age)}): деньги можно забрать только как zwrot — налог Белки 19% с прибыли в каждой выплате. С ${RULES.ikeAgeEarly} лет без налога, если у вас уже есть право на пенсию (например, по стажу); модель этого не учитывает.`,
    })
  if (f.wrapper === 'ikze' && f.age < RULES.ikzeAge)
    items.push({
      bad: f.age < RULES.ikzeAge,
      text: `IKZE до ${RULES.ikzeAge} лет: zwrot — вся выплата (не только прибыль) идёт в доход по шкале PIT: 0% до ${pln(SKALA.free)} дохода в год, ${SKALA.low * 100}% до ${pln(SKALA.threshold)}, ${SKALA.high * 100}% выше. Без других доходов небольшие выплаты бывают даже дешевле, чем 10% после ${RULES.ikzeAge}. Пенсия ZUS добавляется к доходу и съедает kwotę wolną.`,
    })
  if (f.wrapper === 'ikze' && f.age >= RULES.ikzeAge && ok)
    items.push({ text: `IKZE после ${RULES.ikzeAge}: 10% ryczałt со всей выплаты.` })
  if (f.wrapper !== 'taxable' && f.age >= RULES.ikeAge && ok) items.push({ text: `IKE после ${RULES.ikeAge}: выплаты без налога, разом или частями.` })
  if (f.wrapper === 'taxable')
    items.push({ text: 'Обычный счёт: возраст не важен, но с прибыли в каждой продаже — 19% налога Белки, всю жизнь.' })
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
  if (f.wrapper !== 'taxable' && f.age < RULES.ikeAge) marks.push({ xAxis: String(RULES.ikeAge), label: { formatter: 'IKE без налога' } })
  if (f.wrapper === 'ikze' && f.age < RULES.ikzeAge) marks.push({ xAxis: String(RULES.ikzeAge), label: { formatter: 'IKZE 10%' } })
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
        <span class="small muted">Начальная сумма</span>
        <span class="in"><input type="number" min="0" step="1000" :value="f.start" @change="setNum('start', $event.target.value, 0, 1e8)" /> zł</span>
      </label>
      <label class="fld">
        <span class="small muted">Взнос каждый год, в январе</span>
        <span class="in"><input type="number" min="0" step="1000" :value="f.yearly" @change="setNum('yearly', $event.target.value, 0, 1e7)" /> zł</span>
        <span class="small muted">≈ {{ pln(f.yearly / 12) }} в месяц</span>
      </label>
      <label class="fld">
        <span class="small muted">Сколько лет копили</span>
        <span class="in">
          <input type="range" min="1" :max="MAX_SAVED" :value="f.savedYears" @change="setNum('savedYears', $event.target.value, 1, MAX_SAVED)" />
          <b class="num">{{ f.savedYears }}</b>
        </span>
        <span class="small muted">с января {{ startYear }}; данных раньше 2012 года пока нет</span>
      </label>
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
      <div class="fld">
        <span class="small muted">Где лежат деньги</span>
        <div class="seg" role="radiogroup" aria-label="Счёт">
          <button v-for="w in WRAPPERS" :key="w.key" type="button" role="radio" :aria-checked="f.wrapper === w.key" :class="{ active: f.wrapper === w.key }" @click="f.wrapper = w.key">{{ w.label }}</button>
        </div>
        <span class="small muted">{{ splitNote }}</span>
      </div>
      <div class="fld">
        <span class="small muted">Будущие доходности</span>
        <div class="seg" role="radiogroup" aria-label="Ожидания от акций">
          <button v-for="h in HAIRCUTS" :key="h.key" type="button" role="radio" :aria-checked="f.haircut === h.key" :class="{ active: f.haircut === h.key }" @click="f.haircut = h.key">{{ h.label }}</button>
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
      <span class="small muted">{{ weightsLabel(weights) }} · вложено {{ pln(params.basis) }}</span>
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
      </ul>
    </div>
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
      <b>⚠ Осторожно с рискованными пресетами.</b> Будущее здесь собрано из годов 2012–2025, а худший год акций в
      злотых за это время — всего {{ pct(worstEquityYear, true) }}. Обвалов вроде 2008 года (S&P 500 −37% в долларах) или
      2000–2002 в этих данных нет, поэтому «Агрессивный» и «S&P + золото» здесь выглядят надёжнее, чем есть. Что
      такие обвалы делают с портфелем — в <a href="#stress">стресс-тесте</a>.
    </p>
  </div>

  <p class="small muted method">
    Как считается: пенсия начинается сегодня ({{ monthLabel(today) }}) с капиталом, который получился бы при выбранных долях и режиме
    ребалансировки за последние {{ f.savedYears }} {{ yearsWord(f.savedYears) }} накоплений. Будущее неизвестно, поэтому каждый
    будущий год — случайный реальный год {{ HIST_YEARS[0].year }}–{{ HIST_YEARS[HIST_YEARS.length - 1].year }} целиком: доходности всех
    активов в злотых и инфляция того же года; 1000 таких сценариев. Деньги снимаются раз в год в начале года, после
    этого портфель возвращается к целевым долям. EDO в будущем — инфляция прошлого года + маржа {{ pct(EDO_MARGIN) }}.
    Не учтены комиссии брокера и досрочного выкупа EDO, плата за счёт, налог OKI; вычет IKZE при взносах не добавлен к
    капиталу. «Скромнее» и «плохо» снижают доходность акций каждого года — 2012–2025 были для них необычно удачными.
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
}
.in input[type='range'] {
  flex: 1;
  accent-color: var(--series-1);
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
</style>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  simulate,
  inflationAdjustedContributions,
  portfolioXirr,
  maxDrawdown,
  calendarReturns,
  ASSETS,
  MODES,
  DEFAULT_WEIGHTS,
  DEFAULT_YEARS,
  MAX_YEARS,
  CONTRIBUTION_IDX,
  startYearOf,
  weightsLabel,
  PRICES_PLN,
  START_AMOUNT,
  YEARLY_AMOUNT,
} from './model/portfolio.js'
import { pln, kpln, signedPln, pct, monthLabel, yearsWord, contribWord } from './format.js'
import { PRESETS } from './data/presets.js'
import { MARKET } from './data/market.js'
const MARKET_FIRST = MARKET.months[0]
import { ASSET_INFO } from './data/content.js'
import { weights, mode, savedYears, retire } from './state/plan.js'
import { shareLink, openedFromLink } from './state/shareUrl.js'
import ValueChart from './components/ValueChart.vue'
import WeightsSection from './components/WeightsSection.vue'
import ScenarioSection from './components/ScenarioSection.vue'
import DrawdownChart from './components/DrawdownChart.vue'
import ReturnsHeatmap from './components/ReturnsHeatmap.vue'
import Episodes from './components/Episodes.vue'
import CurrencySection from './components/CurrencySection.vue'
import EdoSection from './components/EdoSection.vue'
import AccountsSection from './components/AccountsSection.vue'
import RiskMatrix from './components/RiskMatrix.vue'
import CorrelationTable from './components/CorrelationTable.vue'
import RebalanceSection from './components/RebalanceSection.vue'
import WeightSliders from './components/WeightSliders.vue'
import StressTest from './components/StressTest.vue'
import RetirementSection from './components/RetirementSection.vue'

// Выборы на шагах (доли, режим, годы, пенсия, счета) — в state/plan.js; там же они запоминаются и попадают в адрес
const pageYears = computed(() => Math.max(DEFAULT_YEARS, savedYears.value))

// Все три режима считаются сразу — переключатель режима только выбирает, какой показывать.
// Взносы — общие для всей страницы (поля на шаге «Портфель»; пенсия считает по ним же)
// Плашка «что это за часть портфеля» по клику на полосу долей
const picked = ref(null)
const pick = (key) => (picked.value = picked.value === key ? null : key)
const pickedAsset = computed(() => ASSETS.find((a) => a.key === picked.value) || null)

const contrib = computed(() => ({ start: retire.start, yearly: retire.yearly }))
const sims = computed(() =>
  Object.fromEntries(MODES.map((m) => [m.key, simulate(weights.value, m.key, { startYears: pageYears.value, ...contrib.value })])),
)
const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)))
/** Изменить взнос; оба взноса нулевыми быть не могут — тогда нечего считать */
function setContrib(key, ev) {
  const v = clampInt(ev.target.value, 0, key === 'start' ? 1e8 : 1e7)
  const other = key === 'start' ? retire.yearly : retire.start
  if (v + other <= 0) {
    ev.target.value = retire[key]
    return
  }
  retire[key] = v
  ev.target.value = v
}
const setYears = (v) => (savedYears.value = clampInt(v, 1, MAX_YEARS))

const sim = computed(() => sims.value[mode.value])
const modeInfo = computed(() => MODES.find((m) => m.key === mode.value))
const inflContrib = computed(() => inflationAdjustedContributions(pageYears.value, contrib.value.start, contrib.value.yearly))
const last = computed(() => sims.value.none.total.length - 1)

const kpi = computed(() => {
  const s = sim.value
  const end = last.value
  const total = s.total[end]
  const contributed = s.contributed[end]
  const real = inflContrib.value[end]
  const mdd = maxDrawdown(s.twr)
  return {
    total,
    contributed,
    profit: total - contributed,
    xirr: portfolioXirr(s),
    real,
    realProfit: total - real,
    mdd: mdd.value,
    mddFrom: s.months[mdd.peakAt],
    mddTo: s.months[mdd.at],
    // Худший календарный год (взнос в январе → декабрь) и худшие 12 месяцев подряд — по TWR, без влияния взносов
    worstYear: calendarReturns(s.twr).reduce((a, b) => (b.r < a.r ? b : a)),
    worst12: s.twr.slice(12).reduce(
      (a, v, i) => (v / s.twr[i] - 1 < a.r ? { r: v / s.twr[i] - 1, from: s.months[i], to: s.months[i + 12] } : a),
      { r: Infinity },
    ),
  }
})
// Насколько удачным был период: годовая доходность S&P 500 в PLN
const firstYear = computed(() => startYearOf(pageYears.value))
const sp500Cagr = computed(() => {
  const offset = CONTRIBUTION_IDX[MAX_YEARS - pageYears.value]
  const arr = PRICES_PLN.sp500
  return (arr[arr.length - 1] / arr[offset]) ** (12 / last.value) - 1
})
const firstMonth = computed(() => `янв ${firstYear.value}`)
const lastMonth = computed(() => monthLabel(sims.value.none.months[last.value]))

// ---------- Карточки итогов (шаг «Портфель» и «Итог») ----------
const kpiCards = computed(() => {
  const k = kpi.value
  return [
    { label: 'Стоимость сейчас', value: pln(k.total), note: lastMonth.value },
    { label: 'Внесено', value: pln(k.contributed), note: `${pageYears.value} ${contribWord(pageYears.value)}` },
    { label: 'Заработано', value: signedPln(k.profit), cls: k.profit < 0 ? 'neg' : 'pos', note: 'до налога Белки 19%' },
    { label: 'Доходность в год', value: pct(k.xirr), note: 'XIRR, с учётом дат взносов' },
    { label: 'Сверх инфляции', value: signedPln(k.realProfit), cls: k.realProfit < 0 ? 'neg' : 'pos', note: `взносы в сегодняшних злотых: ${pln(k.real)}` },
    { label: 'Худшая просадка', value: pct(k.mdd), cls: 'neg', note: `${monthLabel(k.mddFrom)} → ${monthLabel(k.mddTo)}` },
    {
      label: 'Худший год',
      value: pct(k.worstYear.r, true),
      cls: k.worstYear.r < 0 ? 'neg' : 'pos',
      note: `${k.worstYear.year}${k.worstYear.ytd ? ' (янв–ноя)' : ''} · любые 12 мес.: ${pct(k.worst12.r, true)}`,
      title: `Худшие 12 месяцев подряд: ${pct(k.worst12.r, true)}, ${monthLabel(k.worst12.from)} → ${monthLabel(k.worst12.to)}`,
    },
  ]
})

// ---------- Шаги ----------
// Ключи шагов совпадают со старыми якорями (#rebalance, #stress, #accounts, #pension), поэтому ссылки в текстах работают.
const STEPS = [
  { key: 'portfolio', title: 'Портфель', question: 'Из чего состоит портфель?' },
  { key: 'rebalance', title: 'Ребалансировка', question: 'Как держать доли?' },
  { key: 'stress', title: 'Проверка на прочность', question: 'Выдержите ли вы просадки?' },
  { key: 'why', title: 'Как это работает', question: 'Зачем нужна каждая часть', optional: true },
  { key: 'accounts', title: 'Где держать', question: 'Какие счета открыть?' },
  { key: 'pension', title: 'Пенсия', question: 'На сколько хватит денег?' },
  { key: 'summary', title: 'Итог', question: 'Ваш план целиком' },
]
const STEP_KEYS = STEPS.map((s) => s.key)
// Якоря внутри шагов: карточки рисков и кризисных эпизодов
const ANCHOR_PREFIX = { 'risk-': 'why', 'ep-': 'stress' }
const ANCHOR_IDS = { edo: 'why', data: 'why' }

const STEP_KEY = 'portfel.step'
const VISITED_KEY = 'portfel.visited'
function readJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}
const step = ref(STEP_KEYS.includes(readJson(STEP_KEY)) ? readJson(STEP_KEY) : 'portfolio')
const visited = ref(new Set([...readJson(VISITED_KEY, [])].filter((k) => STEP_KEYS.includes(k))))
watch(step, (v) => {
  visited.value = new Set([...visited.value, v])
  try {
    localStorage.setItem(STEP_KEY, JSON.stringify(v))
    localStorage.setItem(VISITED_KEY, JSON.stringify([...visited.value]))
  } catch {}
}, { immediate: true })

const stepIdx = computed(() => STEP_KEYS.indexOf(step.value))
const prevStep = computed(() => STEPS[stepIdx.value - 1])
const nextStep = computed(() => STEPS[stepIdx.value + 1])
const stageEl = ref(null)
const stepsList = ref(null)
// На узком экране шаги — горизонтальная полоса: держим текущий шаг в поле зрения
watch(step, async () => {
  await nextTick()
  const ol = stepsList.value
  const cur = ol?.querySelector('.current')
  if (ol && cur && ol.scrollWidth > ol.clientWidth)
    ol.scrollTo({ left: cur.offsetLeft - (ol.clientWidth - cur.offsetWidth) / 2, behavior: 'smooth' })
}, { flush: 'post' })

function scrollToStage() {
  const el = stageEl.value
  if (!el) return
  const top = el.getBoundingClientRect().top + window.scrollY - 12
  if (window.scrollY > top) window.scrollTo({ top })
}
function parseHash(hash) {
  const id = decodeURIComponent((hash || '').replace(/^#\/?/, ''))
  if (STEP_KEYS.includes(id)) return { step: id }
  if (ANCHOR_IDS[id]) return { step: ANCHOR_IDS[id], anchor: id }
  const pre = Object.keys(ANCHOR_PREFIX).find((p) => id.startsWith(p))
  return pre ? { step: ANCHOR_PREFIX[pre], anchor: id } : null
}
async function applyHash() {
  const r = parseHash(location.hash)
  if (!r) return
  const changed = r.step !== step.value
  step.value = r.step
  await nextTick()
  if (r.anchor) document.getElementById(r.anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  else if (changed) scrollToStage()
}
/** Переход на шаг: пишется в адрес, поэтому кнопка «Назад» браузера возвращает на предыдущий шаг */
function go(key) {
  if (location.hash === '#' + key) {
    const anchor = parseHash('#' + key)?.anchor
    return anchor ? document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : scrollToStage()
  }
  location.hash = key
}
onMounted(() => {
  if (parseHash(location.hash)) applyHash()
  else history.replaceState(null, '', '#' + step.value)
  window.addEventListener('hashchange', applyHash)
})
onBeforeUnmount(() => window.removeEventListener('hashchange', applyHash))

// ---------- Сводка по шагам ----------
const toPct = (w) => Object.keys(DEFAULT_WEIGHTS).map((k) => Math.round((w[k] || 0) * 100)).join()
const presetName = computed(() => PRESETS.find((p) => toPct(p.weights) === toPct(weights.value))?.name)
const accountsSum = ref(null)
const pensionSum = ref(null)

const summary = computed(() => {
  const k = kpi.value
  const a = accountsSum.value
  const p = pensionSum.value
  return {
    portfolio: {
      value: presetName.value ? `«${presetName.value}»` : 'Свои доли',
      sub: `${weightsLabel(weights.value)} · ${kpln(contrib.value.start)} + ${kpln(contrib.value.yearly)} в год · ${savedYears.value} ${yearsWord(savedYears.value)}`,
    },
    rebalance: { value: `«${modeInfo.value.label}»`, sub: `итог ${kpln(k.total)} zł · ${pct(k.xirr)} в год` },
    stress: { value: `просадка ${pct(k.mdd)}`, sub: `худший год ${pct(k.worstYear.r, true)} (${k.worstYear.year})` },
    why: { value: 'Справка', sub: 'смешивание, риски, валюта, EDO, данные' },
    accounts: a?.chosen
      ? { value: a.chosen.name, sub: `на руки ${kpln(a.chosen.net)} zł` }
      : { value: 'Вариант не выбран', sub: a ? `лучший по сумме: ${a.best.name}` : '', todo: true },
    pension: p
      ? {
          value: `${pln(p.monthly)} в мес. с ${p.age} лет`,
          sub: `шанс до ${p.targetAge}: ${Math.round(p.success * 100)}% · безопасно ${pln(p.safe)} в мес.`,
          bad: p.success < 0.8,
        }
      : { value: '—', sub: '' },
    summary: { value: '', sub: '' },
  }
})
// ---------- Поделиться планом ----------
const copied = ref(false)
async function copyLink() {
  const url = shareLink('summary')
  try {
    await navigator.clipboard.writeText(url)
  } catch {
    window.prompt('Скопируйте ссылку на план:', url)
    return
  }
  copied.value = true
  setTimeout(() => (copied.value = false), 2000)
}
const fromLink = ref(openedFromLink.value)

const doneCount = computed(() => STEPS.filter((s) => s.key !== 'summary' && visited.value.has(s.key)).length)
</script>

<template>
  <main class="wrap">
    <header class="hero">
      <p class="eyebrow small muted">
        Визуальная памятка · котировки {{ firstMonth }} — {{ lastMonth }}
      </p>
      <h1>Пенсионный портфель: EDO + акции мира + золото</h1>
    </header>

    <div class="layout">
      <nav class="steps" aria-label="Шаги">
        <p class="steps-head small muted">Пройдено {{ doneCount }} из {{ STEPS.length - 1 }} · можно вернуться к любому шагу</p>
        <ol ref="stepsList">
          <li v-for="(s, i) in STEPS" :key="s.key">
            <a
              :href="'#' + s.key"
              class="step-link"
              :class="{ current: step === s.key, done: visited.has(s.key) && step !== s.key }"
              :aria-current="step === s.key ? 'step' : undefined"
              @click.prevent="go(s.key)"
            >
              <span class="step-num" aria-hidden="true">{{ visited.has(s.key) && step !== s.key ? '✓' : i + 1 }}</span>
              <span class="step-text">
                <span class="step-title">{{ s.title }}<span v-if="s.optional" class="muted small"> · по желанию</span></span>
                <span v-if="summary[s.key].value" class="step-value" :class="{ todo: summary[s.key].todo, neg: summary[s.key].bad }">{{ summary[s.key].value }}</span>
                <span v-if="summary[s.key].sub" class="step-sub small muted">{{ summary[s.key].sub }}</span>
              </span>
            </a>
          </li>
        </ol>
        <div class="share-box">
          <button type="button" class="btn share" @click="copyLink">{{ copied ? 'Ссылка скопирована ✓' : 'Поделиться планом' }}</button>
          <p class="small muted">Ссылка со всеми выборами: доли, режим, счета, пенсия</p>
          <a v-if="step !== 'summary'" class="btn coffee" href="https://buycoffee.to/aarudzki" target="_blank" rel="noopener noreferrer">
            <span aria-hidden="true">☕</span> Угостить кофе
          </a>
        </div>
      </nav>

      <div ref="stageEl" class="stage">
        <p v-if="fromLink" class="card small from-link" role="status">
          <span>
            <b>Открыт план по ссылке.</b> Все шаги посчитаны по нему<template v-if="openedFromLink.replaced">, а сохранённые в
            этом браузере настройки заменены</template>. Меняйте что угодно — ссылка отправителя от этого не изменится.
          </span>
          <button type="button" class="link-btn" @click="fromLink = false">Скрыть</button>
        </p>
        <header class="step-head">
          <p class="small muted">Шаг {{ stepIdx + 1 }} из {{ STEPS.length }} · {{ STEPS[stepIdx].title }}</p>
          <h2>{{ STEPS[stepIdx].question }}</h2>
        </header>

        <!-- 1. Портфель -->
        <div v-show="step === 'portfolio'" class="step-body">
          <p class="lead muted">
            Долгосрочные накопления на пенсию, деньги не трогаются до её начала. Старт {{ pln(contrib.start) }}, затем
            каждый январь ещё {{ pln(contrib.yearly) }}, все проценты и дивиденды реинвестируются. Выберите готовый набор
            или настройте доли — ниже сразу видно, что было бы с таким портфелем за последние {{ pageYears }} {{ yearsWord(pageYears) }}.
          </p>
          <div class="card contrib">
            <h3>Сколько вкладываете</h3>
            <div class="contrib-grid">
              <label class="cfld">
                <span class="small muted">На старте, в январе {{ startYearOf(savedYears) }}</span>
                <span class="cin"><input type="number" min="0" step="1000" :value="contrib.start" @change="setContrib('start', $event)" /> zł</span>
              </label>
              <label class="cfld">
                <span class="small muted">Каждый следующий январь</span>
                <span class="cin"><input type="number" min="0" step="1000" :value="contrib.yearly" @change="setContrib('yearly', $event)" /> zł</span>
                <span class="small muted">≈ {{ pln(contrib.yearly / 12) }} в месяц — столько откладывать, чтобы к январю набралась сумма</span>
              </label>
              <label class="cfld">
                <span class="small muted">Сколько лет копите</span>
                <span class="cin">
                  <input type="range" min="1" :max="MAX_YEARS" :value="savedYears" @change="setYears($event.target.value)" />
                  <b class="num">{{ savedYears }}</b>
                </span>
                <span class="small muted">
                  <template v-if="savedYears < 15">
                    пенсия считается по {{ savedYears }} {{ yearsWord(savedYears) }}, а графики на странице — по 15 годам (2012–2026), чтобы было что показать
                  </template>
                  <template v-else-if="savedYears > 15">с {{ firstYear }} года; <span class="tip" title="До 2009–2010 вместо выбранных ETF взяты похожие фонды с более долгой историей: SPY (S&P 500), EFA (акции мира), IEV (акции Европы), WIG (акции Польши). EDO выпускают с октября 2004 — 2002–2004 посчитаны по модели EDO с маржой первой серии EDO1014.">до 2010 — по данным похожих фондов</span></template>
                  <template v-else>с 2012 года — реальные котировки</template>
                </span>
              </label>
            </div>
          </div>

          <div class="card" style="margin-top: 12px">
            <!-- Части полосы и легенды кликабельны: плашка «что это и зачем» -->
            <div class="alloc">
              <template v-for="a in ASSETS" :key="a.key">
                <button
                  v-if="weights[a.key] > 0"
                  type="button"
                  class="alloc-seg"
                  :class="{ picked: picked === a.key }"
                  :style="{ flex: weights[a.key], background: a.color }"
                  :aria-pressed="picked === a.key"
                  :aria-label="`${a.label}: ${Math.round(weights[a.key] * 100)}%, что это`"
                  @click="pick(a.key)"
                >
                  <span v-if="weights[a.key] >= 0.06">{{ Math.round(weights[a.key] * 100) }}%</span>
                </button>
              </template>
            </div>
            <div class="legend" style="margin-top: 8px">
              <template v-for="a in ASSETS" :key="a.key">
                <button v-if="weights[a.key] > 0" type="button" class="legend-btn" :class="{ picked: picked === a.key }" :aria-pressed="picked === a.key" @click="pick(a.key)">
                  <i class="swatch" :style="{ background: a.color }" />{{ a.label }}
                </button>
              </template>
            </div>
            <div class="asset-info" :style="{ '--c': pickedAsset?.color || 'var(--series-1)' }" aria-live="polite">
              <p v-if="!pickedAsset" class="small">
                <b>EDO</b> — {{ ASSET_INFO.edo.hint }}.
                <button type="button" class="link-btn inline" @click="pick('edo')">Что это?</button>
                <span class="muted">Нажмите на любую часть полосы — расскажем, что это и зачем она в портфеле.</span>
              </p>
              <template v-else>
                <div class="ai-head">
                  <i class="swatch" :style="{ background: pickedAsset.color }" /><b>{{ pickedAsset.label }}</b>
                  <span class="small muted">{{ Math.round((weights[picked] || 0) * 100) }}% портфеля</span>
                  <button type="button" class="ai-close" aria-label="Закрыть" @click="picked = null">×</button>
                </div>
                <p class="small"><b>Что это.</b> {{ ASSET_INFO[picked].what }}</p>
                <p class="small"><b>Зачем в портфеле.</b> {{ ASSET_INFO[picked].role }}</p>
                <p class="small"><b>Чем рискует.</b> {{ ASSET_INFO[picked].risk }}</p>
                <p class="small ai-links">
                  <a v-for="l in ASSET_INFO[picked].links" :key="l.id" :href="'#' + l.id" @click.prevent="go(l.id)">{{ l.label }} →</a>
                  <span class="muted tip" :title="pickedAsset.tech">откуда цифры</span>
                </p>
              </template>
            </div>
            <WeightSliders v-model="weights" :mode="mode" :years="pageYears" :start="contrib.start" :yearly="contrib.yearly" />
          </div>

          <section class="kpis">
            <div v-for="c in kpiCards" :key="c.label" class="card kpi" :title="c.title">
              <span class="muted small">{{ c.label }}</span>
              <b class="big" :class="c.cls">{{ c.value }}</b>
              <span class="small muted">{{ c.note }}</span>
            </div>
          </section>
          <p class="small muted" style="margin-top: 8px">
            Режим ребалансировки — «{{ modeInfo.label }}», его выбирают на <a href="#rebalance" @click.prevent="go('rebalance')">следующем шаге</a>.
          </p>

          <p class="card small caveat">
            <template v-if="pageYears === 15">
              <b>Это не прогноз.</b> 2012–2026 — один из лучших периодов для американских акций: S&P 500 давал
              {{ pct(sp500Cagr) }} в год в злотых, а за 100 лет в среднем — около 10% в год в долларах. Бывали и
              <a href="#risk-lostDecade">десятилетия без роста</a>. В менее удачные 15 лет итог был бы заметно скромнее — а
              доля EDO как раз на этот случай.
            </template>
            <template v-else>
              <b>Это не прогноз.</b> За {{ firstYear }}–2026 S&P 500 давал {{ pct(sp500Cagr) }} в год в злотых — в этот
              период уже вошли <template v-if="firstYear <= 2002">обвал 2002, </template><template v-if="firstYear <= 2008">кризис 2008 года, </template>
              укрепление злотого 2004–2008 и рост золота 2000-х. <span class="tip" title="До 2009–2010 вместо выбранных ETF взяты похожие фонды с более долгой историей: SPY (S&P 500), EFA (акции мира), IEV (акции Европы), WIG (акции Польши). EDO выпускают с октября 2004 — 2002–2004 посчитаны по модели EDO с маржой первой серии EDO1014.">До 2010 года данные — по похожим
              фондам с более долгой историей, а EDO за 2002–2004 — по модели</span>: их тогда ещё не было.
            </template>
          </p>

          <section class="section">
            <header>
              <h3>Как рос портфель</h3>
              <p>Стоимость каждой части в злотых по закрытию месяца. Ступенчатая линия — сумма собственных взносов.</p>
            </header>
            <ValueChart :sim="sim" :infl-contrib="inflContrib" />
          </section>
        </div>

        <!-- 2. Ребалансировка -->
        <div v-show="step === 'rebalance'" class="step-body">
          <p class="lead muted">
            Те же взносы и те же котировки, разница только в том, как поддерживаются целевые веса. Перекладывание — раз
            в год, в январе, вместе со взносом. Выбранный режим пересчитывает все шаги.
          </p>
          <RebalanceSection v-model="mode" :sims="sims" />
          <section class="section">
            <header>
              <h3>Доли: цель и реальность</h3>
              <p>Как далеко портфель ушёл от целевых {{ weightsLabel(weights) }} в режиме «{{ modeInfo.label }}».</p>
            </header>
            <WeightsSection :sim="sim" :mode-info="modeInfo" />
          </section>
        </div>

        <!-- 3. Проверка на прочность -->
        <div v-show="step === 'stress'" class="step-body">
          <p class="lead muted">
            Посмотрите на худшие моменты. Если они выглядят слишком страшно — <a href="#portfolio" @click.prevent="go('portfolio')">вернитесь к долям</a>
            и добавьте EDO: их стоимость в кризис не падает, а продолжает расти на проценты (инфляция + маржа). Все шаги
            пересчитаются. <a href="#edo" @click.prevent="go('edo')">Подробнее об EDO →</a>
          </p>
          <section class="section first">
            <header>
              <h3>Просадки и годы</h3>
              <p>Как глубоко падали части портфеля и как распределялись удачные и неудачные годы.</p>
            </header>
            <DrawdownChart :sim="sim" />
            <div style="height: 16px" />
            <ReturnsHeatmap :sim="sim" />
          </section>
          <section class="section">
            <header>
              <h3>Кризисы, которые портфель уже пережил</h3>
              <p>
                Реальные эпизоды за {{ pageYears }} {{ yearsWord(pageYears) }}: изменение каждой части в PLN (серым — в валюте актива) и портфеля целиком. Здесь
                видно, какой хедж сработал, а какой — нет.
              </p>
            </header>
            <Episodes :sim="sim" />
          </section>
          <section class="section">
            <header>
              <h3>Стресс-тест: кризисы{{ pageYears > 15 ? ' и шоки поверх истории' : ', которых в этих 15 годах не было' }}</h3>
              <p>
                Что будет с портфелем сегодня при резком шоке и при десятилетии без роста. Рядом для сравнения — пресеты
                «Классический» и «S&P 500 + золото» (упор на S&P 500 и золото, который выбирал оптимизатор).
              </p>
            </header>
            <StressTest :sim="sim" />
          </section>
        </div>

        <!-- 4. Как это работает -->
        <div v-show="step === 'why'" class="step-body">
          <p class="lead muted">
            Справочный шаг: решений здесь нет, его можно пропустить. Он объясняет, почему портфель собран из разных частей
            и от чего каждая защищает.
          </p>
          <section class="section first">
            <header>
              <h3>Зачем смешивать</h3>
              <p>Сравнение с вариантами «всё в один актив» при тех же взносах и датах.</p>
            </header>
            <ScenarioSection :sim="sim" />
          </section>
          <section class="section">
            <header>
              <h3>Карта рисков</h3>
              <p>Ни один актив не защищает от всего. Смысл портфеля — чтобы на каждый риск нашлась часть, которая его гасит.</p>
            </header>
            <RiskMatrix :sim="sim" />
            <div style="height: 16px" />
            <CorrelationTable :sim="sim" />
          </section>
          <section class="section">
            <header>
              <h3>Валютный риск: злотый как амортизатор и как угроза</h3>
              <p>
                {{ Math.round((1 - weights.edo - weights.poland) * 100) }}% портфеля (по цели) — в активах, оценённых в долларах и евро. Курс злотого может как смягчить падение рынка, так и
                съесть часть роста.
              </p>
            </header>
            <CurrencySection :years="pageYears" />
          </section>
          <section id="edo" class="section">
            <header>
              <h3>EDO: защитная основа</h3>
              <p>
                10-летние облигации Skarbu Państwa: 1-й год — фиксированная ставка, далее инфляция (ноябрь к ноябрю) +
                маржа, проценты капитализируются раз в год. Цена не колеблется — это якорь портфеля.
              </p>
            </header>
            <EdoSection :sim="sim" />
          </section>
          <section id="data" class="section">
            <header>
              <h3>Откуда данные</h3>
              <p>Что стоит за каждым названием на странице и как посчитаны годы, когда нужных фондов ещё не было.</p>
            </header>
            <div class="card small notes">
              <ul>
                <li v-for="a in ASSETS" :key="a.key">
                  <i class="swatch" :style="{ background: a.color }" /><b>{{ a.label }}</b> — {{ a.tech }}.
                </li>
                <li>
                  Котировки — закрытия месяцев (Yahoo Finance), с {{ monthLabel(MARKET_FIRST) }} по {{ lastMonth }}. Выбранные ETF
                  существуют с 2009–2010 года; раньше вместо них взяты похожие фонды с более долгой историей: SPY (S&P 500),
                  EFA (акции мира), IEV (акции Европы), WIG (акции Польши).
                </li>
                <li>
                  EDO выпускают с октября 2004 года. 2002–2004 посчитаны по модели EDO: инфляция прошлого ноября + маржа 3,5% первой
                  серии EDO1014. С 2005 года — реальные январские серии и инфляция GUS.
                </li>
                <li>Все допущения расчёта — на шаге <a href="#summary" @click.prevent="go('summary')">«Итог»</a>.</li>
              </ul>
            </div>
          </section>
        </div>

        <!-- 5. Где держать -->
        <div v-show="step === 'accounts'" class="step-body">
          <p class="lead muted">
            Один и тот же портфель в разных «обёртках»: PKO Super IKE, Alior IKE для ETF плюс отдельный счёт для EDO,
            или без IKE совсем. Считается по тарифам и законам на конец 2026 года. Отметьте кружком свой вариант —
            шаг «Пенсия» посчитает по нему.
          </p>
          <AccountsSection :ideal="sims.none.total[last]" :weights="weights" :years="pageYears" :start="contrib.start" :yearly="contrib.yearly" @summary="accountsSum = $event">
            <template #nav>
              <nav class="step-nav mid" aria-label="Навигация по шагам">
                <p class="small muted mid-note">
                  <template v-if="summary.accounts.todo">Отметьте свой вариант в таблице выше — шаг «Пенсия» посчитает по нему. </template>
                  Ниже — выводы и подробности по счетам. Их можно пропустить.
                </p>
                <button v-if="prevStep" type="button" class="btn" @click="go(prevStep.key)">← {{ prevStep.title }}</button>
                <button v-if="nextStep" type="button" class="btn primary" @click="go(nextStep.key)">Дальше: {{ nextStep.title }} →</button>
              </nav>
            </template>
          </AccountsSection>
        </div>

        <!-- 6. Пенсия -->
        <div v-show="step === 'pension'" class="step-body">
          <p class="lead muted">
            Представим, что пенсия начинается сегодня. Сколько можно снимать каждый месяц, до какого возраста хватит
            денег и что будет, если уйти раньше 60 — с учётом правил IKE и IKZE.
          </p>
          <RetirementSection v-model:saved-years="savedYears" :weights="weights" :mode="mode" @summary="pensionSum = $event" />
        </div>

        <!-- 7. Итог -->
        <div v-show="step === 'summary'" class="step-body">
          <div class="share-row">
            <button type="button" class="btn primary" @click="copyLink">{{ copied ? 'Ссылка скопирована ✓' : 'Поделиться планом' }}</button>
            <span class="small muted">Ссылка откроет этот план со всеми выборами — её можно отправить или сохранить в закладки.</span>
          </div>
          <div class="plan">
            <div v-for="(s, i) in STEPS.slice(0, -1)" :key="s.key" class="card plan-item" :class="{ muted: s.optional }">
              <span class="small muted">{{ i + 1 }}. {{ s.title }}</span>
              <b :class="{ todo: summary[s.key].todo, neg: summary[s.key].bad }">{{ summary[s.key].value }}</b>
              <span class="small muted">{{ summary[s.key].sub }}</span>
              <button type="button" class="link-btn" @click="go(s.key)">{{ s.optional ? 'Открыть' : 'Изменить' }}</button>
            </div>
          </div>

          <section class="kpis">
            <div v-for="c in kpiCards" :key="c.label" class="card kpi" :title="c.title">
              <span class="muted small">{{ c.label }}</span>
              <b class="big" :class="c.cls">{{ c.value }}</b>
              <span class="small muted">{{ c.note }}</span>
            </div>
          </section>

          <aside class="card support">
            <div class="support-text">
              <b>Калькулятор бесплатный и без рекламы</b>
              <p class="small muted">
                Если он помог разобраться с планом, можно поддержать автора — это помогает обновлять данные и добавлять новое.
              </p>
            </div>
            <a class="support-link" href="https://buycoffee.to/aarudzki" target="_blank" rel="noopener noreferrer">
              <img
                src="https://buycoffee.to/static/img/share/share-button-primary--pl.png"
                alt="Postaw mi kawę na buycoffee.to — угостить автора кофе"
                width="200"
                height="52"
                loading="lazy"
                referrerpolicy="no-referrer"
              />
            </a>
          </aside>

          <section class="section">
            <header>
              <h3>Допущения и источники</h3>
            </header>
            <div class="card small notes">
              <ul>
                <li>
                  Взносы: {{ pln(contrib.start) }} в начале января {{ firstYear }} и по {{ pln(contrib.yearly) }} каждый январь до 2026
                  ({{ pageYears }} {{ contribWord(pageYears) }}). Покупка — по цене закрытия декабря. Ребалансировка (если выбрана) — раз в год в момент
                  взноса. При полной ребалансировке EDO выкупаются досрочно с комиссией из листа эмиссионного (1 zł до EDO0120,
                  2 zł с EDO0121 до EDO0134, с серии EDO0135 — 3 zł, но не больше начисленных процентов); первыми продаются серии с самой
                  низкой маржой.
                </li>
                <li v-if="pageYears > 15">
                  Продление истории до 2002 года (данные с декабря 2001): S&P 500 до 2010-09 склеен с SPY (с дивидендами);
                  MSCI World до 2009-09 — 55% SPY + 45% EFA в EUR (через курс FRED DEXUSEU); MSCI Europe до 2009-10 — IEV в EUR;
                  польские акции до 2011-01 — индекс WIG (total return), 2011–2018 — IPOL; курсы USD/PLN и EUR/PLN до 2011-12 —
                  таблицы NBP; ставки 3M — FRED. EDO за 2005–2011 — реальные январские серии EDO0115–EDO0121, за 2002–2004
                  (до запуска EDO в октябре 2004) — экстраполяция по модели EDO с маржой 3,5% первой серии EDO1014 и фактической
                  инфляцией GUS.
                </li>
                <li>
                  MSCI World — iShares Core MSCI World UCITS ETF (IWDA, EUR, накопительный); S&P 500 — iShares Core S&P 500
                  UCITS ETF (CSPX, USD, накопительный). Дивиденды уже внутри цены, комиссии фондов учтены. Пересчёт в PLN по
                  месячному курсу.
                </li>
                <li>
                  MSCI Europe — iShares Core MSCI Europe UCITS ETF (IMAE, EUR, накопительный) × EUR/PLN. Польские акции —
                  Beta ETF WIG20TR (PLN, накопительный) с 2019 года; раньше его не было, поэтому до 2019 взята доходность
                  iShares MSCI Poland (IPOL, USD) × USD/PLN. В 2019–2026 ряды почти совпадали по движению (корреляция 0,98),
                  но IPOL отставал примерно на 1,7% в год. По умолчанию обе доли — 0%: добавляются ползунками.
                </li>
                <li>
                  Золото — цена COMEX × USD/PLN, без хеджирования курса (как iShares Physical Gold на зарубежной бирже).
                  Комиссия фонда (0,12–0,4% в год) здесь не учтена; PZU ETF Gold на GPW — с PLN-хеджем, он посчитан
                  отдельно в разделе «Где держать».
                </li>
                <li>
                  EDO — реальные параметры январских серий EDO0122–EDO0136 (листы эмиссионные) и инфляция GUS. Модель сверена с
                  официальными таблицами процентов (EDO0122 → 156,01 zł за 100 zł). Через 10 лет транш реинвестируется в новую
                  серию (без льготной цены обмена 99,90 zł).
                </li>
                <li>
                  Все графики выше — до налогов и комиссий брокера. Как они меняют результат в разных счетах (IKE, IKZE, OKI,
                  обычный счёт), посчитано в разделе <a href="#accounts">«Где держать»</a>.
                </li>
                <li>
                  Горизонт — до пенсии, досрочное изъятие не планируется. В крайнем случае деньги доступны: ETF и золото
                  продаются за день, EDO можно выкупить досрочно с небольшой комиссией (без потери номинала).
                </li>
                <li>Котировки: Yahoo Finance (закрытия месяцев), загружено 2 декабря 2026. Данные зашиты в проект.</li>
              </ul>
            </div>
          </section>
        </div>

        <nav class="step-nav" aria-label="Навигация по шагам">
          <button v-if="prevStep" type="button" class="btn" @click="go(prevStep.key)">← {{ prevStep.title }}</button>
          <span v-else />
          <button v-if="nextStep" type="button" class="btn primary" @click="go(nextStep.key)">
            {{ nextStep.optional ? 'Далее' : 'Дальше' }}: {{ nextStep.title }} →
          </button>
          <button v-else type="button" class="btn" @click="go('portfolio')">↺ Пройти заново с начала</button>
        </nav>
      </div>
    </div>

    <footer class="disclaimer small muted">
      <p>Прошлые результаты не гарантируют будущих. Это памятка, а не инвестиционная рекомендация.</p>
      <div class="author">
        <p>
          Автор:
          <a href="https://www.threads.com/@aarudzki" target="_blank" rel="noopener noreferrer">@aarudzki</a>
          — разбираю пенсионную систему Польши в Threads.
        </p>
        <p class="author-coffee">
          Если калькулятор пригодился, можно
          <a href="https://buycoffee.to/aarudzki" target="_blank" rel="noopener noreferrer">угостить автора кофе</a>.
        </p>
      </div>
    </footer>
  </main>
</template>

<style scoped>
.hero {
  max-width: 860px;
}
.eyebrow {
  margin-bottom: 8px;
}
.lead {
  font-size: 16px;
  max-width: 760px;
  margin-bottom: 16px;
}

/* ---------- раскладка: шаги слева, содержимое справа ---------- */
.layout {
  display: grid;
  grid-template-columns: 270px minmax(0, 1fr);
  gap: 28px;
  margin-top: 24px;
  align-items: start;
}
.steps {
  position: sticky;
  top: 16px;
}
.steps-head {
  margin-bottom: 8px;
}
.steps ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.step-link {
  display: flex;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 12px;
  border: 1px solid transparent;
  color: var(--text);
  text-decoration: none;
}
.step-link:hover {
  background: var(--surface-2);
}
.step-link.current {
  background: var(--surface);
  border-color: var(--series-1);
  box-shadow: inset 0 0 0 1px var(--series-1);
}
.step-link:focus-visible {
  outline: 2px solid var(--series-1);
  outline-offset: 2px;
}
.step-num {
  flex: none;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  font-size: 12px;
  font-weight: 600;
  background: var(--surface-2);
  border: 1px solid var(--border);
  color: var(--text-2);
}
.step-link.current .step-num {
  background: var(--series-1);
  border-color: var(--series-1);
  color: #fff;
}
.step-link.done .step-num {
  color: var(--good-text);
  border-color: var(--good-text);
}
.step-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.35;
}
.step-title {
  font-weight: 600;
  font-size: 14px;
}
.step-value {
  font-size: 13px;
}
.step-sub {
  font-size: 12px;
}
.todo {
  color: var(--bad-text);
  font-weight: 400;
}

.step-head {
  margin-bottom: 12px;
}
.step-head h2 {
  margin-top: 2px;
  font-size: 26px;
}
.section {
  margin-top: 36px;
}
.section.first {
  margin-top: 8px;
}
.section > header h3 {
  font-size: 19px;
}

.step-nav {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 40px;
  padding-top: 20px;
  border-top: 1px solid var(--border);
}
.disclaimer .author {
  margin-top: 16px;
}
.disclaimer .author p + p {
  margin-top: 4px;
}
.step-nav.mid {
  flex-wrap: wrap;
  align-items: center;
  margin-top: 20px;
  padding: 14px 0;
  border-bottom: 1px solid var(--border);
}
.mid-note {
  flex-basis: 100%;
  margin: 0;
}
.btn {
  font: inherit;
  font-size: 14px;
  padding: 10px 16px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}
.btn:hover {
  border-color: var(--axis);
}
.btn.primary {
  background: var(--series-1);
  border-color: var(--series-1);
  color: #fff;
  font-weight: 600;
}
.btn:focus-visible {
  outline: 2px solid var(--series-1);
  outline-offset: 2px;
}
.link-btn {
  align-self: flex-start;
  margin-top: 6px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: 13px;
  color: var(--series-1);
  cursor: pointer;
  text-decoration: underline;
}


/* ---------- поделиться ---------- */
.share-box {
  margin-top: 14px;
  padding: 0 10px;
}
.share-box .btn {
  width: 100%;
}
.share-box p {
  margin: 6px 0 0;
  font-size: 12px;
}
.share-box .btn.coffee {
  display: block;
  box-sizing: border-box;
  margin-top: 14px;
  text-align: center;
  text-decoration: none;
  color: var(--text-2);
  background: transparent;
}
.share-box .btn.coffee:hover {
  color: var(--text);
}
.share-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin-bottom: 16px;
}
.from-link {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  margin: 0 0 16px;
  border-left: 3px solid var(--series-1);
}
.from-link .link-btn {
  margin-top: 0;
  flex: none;
}

/* ---------- итог ---------- */
.plan {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
  gap: 12px;
}
.plan-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 16px;
}
.plan-item b {
  font-size: 16px;
}

.support {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
  margin-top: 20px;
}
.support-text {
  flex: 1 1 280px;
}
.support-text p {
  margin: 4px 0 0;
}
.support-link {
  flex: none;
  line-height: 0;
  border-radius: 10px;
}
.support-link img {
  width: 200px;
  height: auto;
}
.support-link:focus-visible {
  outline: 2px solid var(--series-1);
  outline-offset: 2px;
}

/* ---------- шаг «Портфель» ---------- */
.contrib h3 {
  font-size: 16px;
  margin-bottom: 10px;
}
.contrib-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  gap: 12px 20px;
}
.cfld {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.cin {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cin input[type='number'] {
  width: 130px;
  font: inherit;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
}
.cin input[type='range'] {
  flex: 1;
}
.seg {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 3px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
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
.alloc {
  display: flex;
  gap: 2px;
  height: 36px;
  border-radius: 10px;
  overflow: hidden;
}
.alloc-seg {
  display: flex;
  align-items: center;
  padding: 0 10px;
  min-width: 0;
  border: 0;
  font: inherit;
  cursor: pointer;
}
.alloc-seg:hover,
.alloc-seg.picked {
  filter: brightness(1.15);
  box-shadow: inset 0 -3px 0 rgba(255, 255, 255, 0.85);
}
.alloc-seg:focus-visible,
.legend-btn:focus-visible {
  outline: 2px solid var(--text);
  outline-offset: 1px;
}
.legend-btn {
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
  text-decoration: underline dotted var(--axis);
  text-underline-offset: 3px;
}
.legend-btn.picked {
  color: var(--text);
  font-weight: 600;
}
.asset-info {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border-left: 3px solid var(--c);
  background: color-mix(in oklab, var(--c) 9%, transparent);
}
.asset-info p {
  margin: 4px 0 0;
}
.asset-info p:first-child {
  margin-top: 0;
}
.ai-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ai-close {
  margin-left: auto;
  border: 0;
  background: none;
  color: var(--text-2);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.ai-links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
}
.link-btn.inline {
  margin: 0 4px 0 0;
}
.alloc-seg span {
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.alloc-seg:last-child span {
  color: #0b0b0b;
}
.caveat {
  margin-top: 16px;
  border-left: 3px solid var(--series-4);
}
.kpis {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr));
  gap: 10px;
  margin-top: 20px;
}
.kpi {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 14px;
}
.big {
  font-size: 19px;
  letter-spacing: -0.01em;
}
.notes ul {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* ---------- футер ---------- */
.disclaimer {
  margin-top: 40px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}

/* ---------- десктоп: «кофе» уже есть в сайдбаре, в футере не дублируем ---------- */
@media (min-width: 961px) {
  .disclaimer .author-coffee {
    display: none;
  }
}

/* ---------- узкий экран: шаги — горизонтальная полоса сверху ---------- */
@media (max-width: 960px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
  .steps {
    top: 0;
    z-index: 5;
    margin: 0 -16px;
    padding: 8px 16px;
    background: var(--page);
    border-bottom: 1px solid var(--border);
  }
  .steps-head,
  .share-box {
    display: none;
  }
  .steps ol {
    position: relative;
    flex-direction: row;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .step-link {
    flex: none;
    width: 170px;
    padding: 6px 8px;
  }
  .step-sub {
    display: none;
  }
  .step-value {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .step-head h2 {
    font-size: 22px;
  }
}
</style>

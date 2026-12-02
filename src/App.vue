<script setup>
import { computed, ref, watch } from 'vue'
import {
  simulate,
  inflationAdjustedContributions,
  portfolioXirr,
  maxDrawdown,
  calendarReturns,
  ASSETS,
  MODES,
  DEFAULT_WEIGHTS,
  weightsLabel,
  PRICES_PLN,
  START_AMOUNT,
  YEARLY_AMOUNT,
} from './model/portfolio.js'
import { pln, signedPln, pct, monthLabel } from './format.js'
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

// Целевые доли — ползунки в шапке. Запоминаются в браузере (только удобство, без него всё работает).
const WEIGHTS_KEY = 'portfel.weights'
function loadWeights() {
  try {
    const w = JSON.parse(localStorage.getItem(WEIGHTS_KEY))
    const keys = Object.keys(DEFAULT_WEIGHTS)
    // Новых активов в старом сохранении может не быть — считаем их нулём
    const full = w && Object.fromEntries(keys.map((k) => [k, w[k] ?? 0]))
    if (full && keys.every((k) => Number.isFinite(full[k]) && full[k] >= 0) && Math.abs(keys.reduce((s, k) => s + full[k], 0) - 1) < 1e-6)
      return full
  } catch {}
  return { ...DEFAULT_WEIGHTS }
}
const weights = ref(loadWeights())
watch(weights, (v) => {
  try {
    localStorage.setItem(WEIGHTS_KEY, JSON.stringify(v))
  } catch {}
})

// Все три режима считаются сразу — переключатель режима только выбирает, какой показывать.
const sims = computed(() => Object.fromEntries(MODES.map((m) => [m.key, simulate(weights.value, m.key)])))

// Выбранный режим запоминается в браузере
const STORAGE_KEY = 'portfel.mode'
let saved = null
try {
  saved = localStorage.getItem(STORAGE_KEY)
} catch {}
const mode = ref(MODES.some((m) => m.key === saved) ? saved : 'none')
watch(mode, (v) => {
  try {
    localStorage.setItem(STORAGE_KEY, v)
  } catch {}
})

const sim = computed(() => sims.value[mode.value])
const modeInfo = computed(() => MODES.find((m) => m.key === mode.value))
const inflContrib = inflationAdjustedContributions()
const last = sims.value.none.total.length - 1

const kpi = computed(() => {
  const s = sim.value
  const total = s.total[last]
  const contributed = s.contributed[last]
  const real = inflContrib[last]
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
const sp500Cagr = (PRICES_PLN.sp500[last] / PRICES_PLN.sp500[0]) ** (12 / last) - 1
const firstMonth = 'янв 2012'
const lastMonth = monthLabel(sims.value.none.months[last])
</script>

<template>
  <main class="wrap">
    <header class="hero">
      <p class="eyebrow small muted">Визуальная памятка · реальные котировки {{ firstMonth }} — {{ lastMonth }}</p>
      <h1>Пенсионный портфель: EDO + акции мира + золото</h1>
      <p class="lead muted">
        Долгосрочные накопления на пенсию, деньги не трогаются до её начала. Старт {{ pln(START_AMOUNT) }}, затем
        каждый январь ещё {{ pln(YEARLY_AMOUNT) }}, все проценты и дивиденды реинвестируются. Ниже — что
        случилось бы с таким портфелем за последние 15 лет и от каких рисков защищает каждая его часть.
      </p>
      <p class="mode-note small">
        <b>Режим ребалансировки «{{ modeInfo.label }}».</b> {{ modeInfo.text }} Сменить режим можно в блоке
        <a href="#rebalance">«Ребалансировка»</a>, доли — ползунками ниже; пересчитывается вся страница.
      </p>
      <div class="alloc">
        <template v-for="a in ASSETS" :key="a.key">
          <div v-if="weights[a.key] > 0" class="alloc-seg" :style="{ flex: weights[a.key], background: a.color }">
            <span v-if="weights[a.key] >= 0.06">{{ Math.round(weights[a.key] * 100) }}%</span>
          </div>
        </template>
      </div>
      <div class="legend" style="margin-top: 8px">
        <template v-for="a in ASSETS" :key="a.key"><span v-if="weights[a.key] > 0"><i class="swatch" :style="{ background: a.color }" />{{ a.full }}</span></template>
      </div>
      <WeightSliders v-model="weights" :mode="mode" />
    </header>

    <section class="kpis">
      <div class="card kpi">
        <span class="muted small">Стоимость сейчас</span>
        <b class="big">{{ pln(kpi.total) }}</b>
        <span class="small muted">{{ lastMonth }}</span>
      </div>
      <div class="card kpi">
        <span class="muted small">Внесено</span>
        <b class="big">{{ pln(kpi.contributed) }}</b>
        <span class="small muted">15 взносов</span>
      </div>
      <div class="card kpi">
        <span class="muted small">Заработано</span>
        <b class="big" :class="kpi.profit < 0 ? 'neg' : 'pos'">{{ signedPln(kpi.profit) }}</b>
        <span class="small muted">до налога Белки 19%</span>
      </div>
      <div class="card kpi">
        <span class="muted small">Доходность в год</span>
        <b class="big">{{ pct(kpi.xirr) }}</b>
        <span class="small muted">XIRR, с учётом дат взносов</span>
      </div>
      <div class="card kpi">
        <span class="muted small">Сверх инфляции</span>
        <b class="big" :class="kpi.realProfit < 0 ? 'neg' : 'pos'">{{ signedPln(kpi.realProfit) }}</b>
        <span class="small muted">взносы в сегодняшних злотых: {{ pln(kpi.real) }}</span>
      </div>
      <div class="card kpi">
        <span class="muted small">Худшая просадка</span>
        <b class="big neg">{{ pct(kpi.mdd) }}</b>
        <span class="small muted">{{ monthLabel(kpi.mddFrom) }} → {{ monthLabel(kpi.mddTo) }}</span>
      </div>
      <div
        class="card kpi"
        :title="`Худшие 12 месяцев подряд: ${pct(kpi.worst12.r, true)}, ${monthLabel(kpi.worst12.from)} → ${monthLabel(kpi.worst12.to)}`"
      >
        <span class="muted small">Худший год</span>
        <b class="big" :class="kpi.worstYear.r < 0 ? 'neg' : 'pos'">{{ pct(kpi.worstYear.r, true) }}</b>
        <span class="small muted">
          {{ kpi.worstYear.year }}{{ kpi.worstYear.ytd ? ' (янв–ноя)' : '' }} · любые 12 мес.: {{ pct(kpi.worst12.r, true) }}
        </span>
      </div>
    </section>

    <p class="card small caveat">
      <b>Это не прогноз.</b> 2012–2026 — один из лучших периодов для американских акций: S&P 500 давал
      {{ pct(sp500Cagr) }} в год в злотых, а за 100 лет в среднем — около 10% в год в долларах. Бывали и
      <a href="#risk-lostDecade">десятилетия без роста</a>. В менее удачные 15 лет итог был бы заметно скромнее — а
      доля EDO как раз на этот случай.
    </p>

    <section class="section">
      <header>
        <h2>Как рос портфель</h2>
        <p>Стоимость каждой части в злотых по закрытию месяца. Ступенчатая линия — сумма собственных взносов.</p>
      </header>
      <ValueChart :sim="sim" :infl-contrib="inflContrib" />
    </section>

    <section class="section">
      <header>
        <h2>Доли: цель и реальность</h2>
        <p>Как далеко портфель ушёл от целевых {{ weightsLabel(weights) }} в выбранном режиме ребалансировки.</p>
      </header>
      <WeightsSection :sim="sim" :mode-info="modeInfo" />
    </section>

    <section class="section" id="rebalance">
      <header>
        <h2>Ребалансировка: сравнение режимов</h2>
        <p>
          Те же взносы и те же котировки, разница только в том, как поддерживаются целевые веса. Перекладывание —
          раз в год, в январе, вместе со взносом.
        </p>
      </header>
      <RebalanceSection v-model="mode" :sims="sims" />
    </section>

    <section class="section">
      <header>
        <h2>Зачем смешивать</h2>
        <p>Сравнение с вариантами «всё в один актив» при тех же взносах и датах.</p>
      </header>
      <ScenarioSection :sim="sim" />
    </section>

    <section class="section">
      <header>
        <h2>Просадки и годы</h2>
        <p>Как глубоко падали части портфеля и как распределялись удачные и неудачные годы.</p>
      </header>
      <DrawdownChart :sim="sim" />
      <div style="height: 16px" />
      <ReturnsHeatmap :sim="sim" />
    </section>

    <section class="section">
      <header>
        <h2>Кризисы, которые портфель уже пережил</h2>
        <p>
          Реальные эпизоды за 15 лет: изменение каждой части в PLN (серым — в валюте актива) и портфеля целиком. Здесь
          видно, какой хедж сработал, а какой — нет.
        </p>
      </header>
      <Episodes :sim="sim" />
    </section>

    <section class="section" id="stress">
      <header>
        <h2>Стресс-тест: кризисы, которых в этих 15 годах не было</h2>
        <p>
          Что будет с портфелем сегодня при резком шоке и при десятилетии без роста. Рядом для сравнения — пресеты
          «Классический» и «S&P + золото» (упор на S&P 500 и золото, который выбирал оптимизатор).
        </p>
      </header>
      <StressTest :sim="sim" />
    </section>

    <section class="section">
      <header>
        <h2>Карта рисков</h2>
        <p>Ни один актив не защищает от всего. Смысл портфеля — чтобы на каждый риск нашлась часть, которая его гасит.</p>
      </header>
      <RiskMatrix :sim="sim" />
      <div style="height: 16px" />
      <CorrelationTable :sim="sim" />
    </section>

    <section class="section">
      <header>
        <h2>Валютный риск: злотый как амортизатор и как угроза</h2>
        <p>
          {{ Math.round((1 - weights.edo - weights.poland) * 100) }}% портфеля (по цели) — в активах, оценённых в долларах и евро. Курс злотого может как смягчить падение рынка, так и
          съесть часть роста.
        </p>
      </header>
      <CurrencySection />
    </section>

    <section class="section">
      <header>
        <h2>EDO: защитная основа</h2>
        <p>
          10-летние облигации Skarbu Państwa: 1-й год — фиксированная ставка, далее инфляция (ноябрь к ноябрю) +
          маржа, проценты капитализируются раз в год. Цена не колеблется — это якорь портфеля.
        </p>
      </header>
      <EdoSection :sim="sim" />
    </section>

    <section class="section" id="accounts">
      <header>
        <h2>Где держать: IKE, IKZE, OKI и комиссии</h2>
        <p>
          Один и тот же портфель в разных «обёртках»: PKO Super IKE, Alior IKE для ETF плюс отдельный счёт для EDO,
          или без IKE совсем. Считается по тарифам и законам на конец 2026 года.
        </p>
      </header>
      <AccountsSection :ideal="sims.none.total[last]" :weights="weights" />
    </section>

    <section class="section" id="pension">
      <header>
        <h2>Пенсия: на сколько хватит</h2>
        <p>
          Представим, что пенсия начинается сегодня. Сколько можно снимать каждый месяц, до какого возраста хватит
          денег и что будет, если уйти раньше 60 — с учётом правил IKE и IKZE.
        </p>
      </header>
      <RetirementSection :weights="weights" :mode="mode" />
    </section>

    <section class="section">
      <header>
        <h2>Допущения и источники</h2>
      </header>
      <div class="card small notes">
        <ul>
          <li>
            Взносы: {{ pln(START_AMOUNT) }} в начале января 2012 и по {{ pln(YEARLY_AMOUNT) }} каждый январь до 2026
            (15 взносов). Покупка — по цене закрытия декабря. Ребалансировка (если выбрана) — раз в год в момент
            взноса. При полной ребалансировке EDO выкупаются досрочно с комиссией из листа эмиссионного (2 zł с
            облигации, с серии EDO0135 — 3 zł, но не больше начисленных процентов); первыми продаются серии с самой
            низкой маржой.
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
          <li>Прошлые результаты не гарантируют будущих. Это памятка, а не инвестиционная рекомендация.</li>
        </ul>
      </div>
    </section>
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
  margin-top: 12px;
  font-size: 16px;
}
.mode-note {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.alloc {
  display: flex;
  gap: 2px;
  margin-top: 20px;
  height: 36px;
  border-radius: 10px;
  overflow: hidden;
}
.alloc-seg {
  display: flex;
  align-items: center;
  padding: 0 10px;
  min-width: 0;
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
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  margin-top: 28px;
}
@media (min-width: 640px) {
  .kpis {
    grid-template-columns: repeat(3, 1fr);
  }
}
@media (min-width: 1100px) {
  .kpis {
    grid-template-columns: repeat(7, 1fr);
    gap: 10px;
  }
  .kpis .kpi {
    padding: 14px;
  }
  .kpis .big {
    font-size: 19px;
  }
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
.notes ul {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
</style>

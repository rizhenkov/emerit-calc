<script setup>
import { computed, ref, watch } from 'vue'
import {
  simulate,
  inflationAdjustedContributions,
  portfolioXirr,
  maxDrawdown,
  ASSETS,
  MODES,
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
import ModeSwitch from './components/ModeSwitch.vue'
import RebalanceSection from './components/RebalanceSection.vue'

// Все три варианта считаются один раз — переключатель только выбирает, какой показывать.
const sims = Object.fromEntries(MODES.map((m) => [m.key, simulate(undefined, m.key)]))

// Выбранный режим запоминается в браузере (только удобство, без него всё работает)
const STORAGE_KEY = 'portfel.mode'
let saved = null
try {
  saved = localStorage.getItem(STORAGE_KEY)
} catch {}
const mode = ref(sims[saved] ? saved : 'none')
watch(mode, (v) => {
  try {
    localStorage.setItem(STORAGE_KEY, v)
  } catch {}
})

const sim = computed(() => sims[mode.value])
const modeInfo = computed(() => MODES.find((m) => m.key === mode.value))
const inflContrib = inflationAdjustedContributions()
const last = sims.none.total.length - 1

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
  }
})
const firstMonth = 'янв 2012'
const lastMonth = monthLabel(sims.none.months[last])
</script>

<template>
  <ModeSwitch v-model="mode" />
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
        <b>Режим «{{ modeInfo.label }}».</b> {{ modeInfo.text }} Переключатель вверху пересчитывает всю страницу.
      </p>
      <div class="alloc">
        <div v-for="a in ASSETS" :key="a.key" class="alloc-seg" :style="{ flex: a.weight, background: a.color }">
          <span>{{ Math.round(a.weight * 100) }}%</span>
        </div>
      </div>
      <div class="legend" style="margin-top: 8px">
        <span v-for="a in ASSETS" :key="a.key"><i class="swatch" :style="{ background: a.color }" />{{ a.full }}</span>
      </div>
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
    </section>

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
        <p>Как далеко портфель ушёл от 40/25/25/10 в выбранном режиме ребалансировки.</p>
      </header>
      <WeightsSection :sim="sim" :mode-info="modeInfo" />
    </section>

    <section class="section">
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

    <section class="section">
      <header>
        <h2>Карта рисков</h2>
        <p>Ни один актив не защищает от всего. Смысл портфеля — чтобы на каждый риск нашлась часть, которая его гасит.</p>
      </header>
      <RiskMatrix />
      <div style="height: 16px" />
      <CorrelationTable :sim="sim" />
    </section>

    <section class="section">
      <header>
        <h2>Валютный риск: злотый как амортизатор и как угроза</h2>
        <p>
          60% портфеля — в активах, оценённых в долларах и евро. Курс злотого может как смягчить падение рынка, так и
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
      <AccountsSection :ideal="sims.none.total[last]" />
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
            Золото — цена COMEX × USD/PLN: так ведёт себя золотой ETF в PLN на GPW без хеджирования курса. Комиссия
            фонда (около 0,5–0,7% в год) не учтена, поэтому реальный результат по золоту немного ниже.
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
    grid-template-columns: repeat(6, 1fr);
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

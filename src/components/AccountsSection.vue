<script setup>
import { computed, watchEffect } from 'vue'
import { STRUCTURES, RYCZALT_RATES, ACCOUNT_FACTS, ACCOUNT_SOURCES, TARIFF, ikzeRefund, ikzeLimit, SKALA, skalaTax, LIMITS_2027 } from '../data/accounts.js'
import { simulateStructure } from '../model/accounts.js'
import { startYearOf } from '../model/portfolio.js'
import { VENUE_PRICES_BASE, VENUE_PRICES_NO_HEDGE } from '../model/instruments.js'
import { pln, pct, kpln, yearsWord } from '../format.js'
import { taxOpts as opts, accountChoice, taxOf } from '../state/accountChoice.js'

const props = defineProps({ ideal: Number, weights: Object, years: { type: Number, default: 15 }, start: Number, yearly: Number })
// Итог блока для сводки шагов: выбранный вариант (или null) и лучший по сумме на руки
const emit = defineEmits(['summary'])
const startYear = computed(() => startYearOf(props.years))
const yearsLabel = computed(() => `${props.years} ${yearsWord(props.years)}`)

// Настройки налога (общие с пенсионным блоком): считать ли IKZE и от какой формы налогообложения считается вычет
const tax = computed(() => taxOf(opts))
// Выбранная структура уходит в пенсионный блок; повторный клик снимает выбор
const chosenStructure = computed(() => STRUCTURES.find((s) => s.key === accountChoice.structure))
const choose = (key) => (accountChoice.structure = accountChoice.structure === key ? null : key)
// Эффективная ставка вычета для типичного взноса в IKZE (~10 тыс. в год)
const TYPICAL_IKZE = 10000
const rateEff = computed(() => ikzeRefund(tax.value, TYPICAL_IKZE) / TYPICAL_IKZE)
const rateLabel = computed(() => pct(rateEff.value).replace(',0%', '%'))
const regimeNote = computed(() => {
  if (opts.regime === 'ryczalt')
    return `Взнос вычитается из przychodu, экономия — ${rateLabel.value} от взноса. Лимит IKZE для JDG — ${pln(ikzeLimit(tax.value))} в год.`
  const inc = tax.value.income
  if (inc <= SKALA.free) return 'Доход в пределах kwoty wolnej — налога нет, вычет IKZE ничего не даст.'
  if (inc - TYPICAL_IKZE >= SKALA.threshold) return 'Весь взнос в IKZE вычитается из дохода выше порога 120 000 zł — экономия 32%.'
  if (inc > SKALA.threshold) return `Часть взноса снимается с порога 32%, часть — с 12%: в среднем ${rateLabel.value}.`
  return `Доход ниже порога 120 000 zł — экономия ${rateLabel.value} от взноса.`
})

const results = computed(() => {
  const rows = STRUCTURES.filter((s) => opts.ikze || !s.ikze).map((s) => ({
    ...s,
    r: simulateStructure(s, { tax: tax.value, weights: props.weights, startYears: props.years, start: props.start, yearly: props.yearly }),
  }))
  const base = rows.find((x) => x.key === 'superike').r.net
  return rows.map((x) => ({ ...x, vsSuper: x.r.net - base, vsIdeal: x.r.net - props.ideal }))
})
const sorted = computed(() => [...results.value].sort((a, b) => b.r.net - a.r.net))
const best = computed(() => sorted.value[0])
watchEffect(() => {
  const c = results.value.find((x) => x.key === accountChoice.structure)
  emit('summary', {
    chosen: c ? { key: c.key, name: c.name, net: c.r.net } : null,
    best: { key: best.value.key, name: best.value.name, net: best.value.r.net },
  })
})
// Карточка плюсов и минусов: выбранный вариант, а пока ничего не выбрано — лучший по сумме на руки
const focus = computed(() => results.value.find((x) => x.key === accountChoice.structure) || best.value)
const by = computed(() => Object.fromEntries(results.value.map((x) => [x.key, x])))
const maxNet = computed(() => Math.max(props.ideal, ...results.value.map((x) => x.r.net)))
const minNet = computed(() => Math.min(...results.value.map((x) => x.r.net)))
// Ось полос начинается не с нуля, чтобы были видны различия; база подписана
const axisMin = computed(() => Math.floor((minNet.value * 0.9) / 50000) * 50000)
const barW = (v) => ((v - axisMin.value) / (maxNet.value - axisMin.value)) * 100 + '%'

// Во что обходятся ETF на GPW в Super IKE: TER выше, плюс хедж (от IKZE не зависит — считаем один раз)
const SUPER = STRUCTURES.find((s) => s.key === 'superike')
const gpwEffect = computed(() => {
  const w = props.weights
  const base = simulateStructure(SUPER, { prices: VENUE_PRICES_BASE, weights: w, startYears: props.years, start: props.start, yearly: props.yearly }).net
  const noHedge = simulateStructure(SUPER, { prices: VENUE_PRICES_NO_HEDGE, weights: w, startYears: props.years, start: props.start, yearly: props.yearly }).net
  const actual = simulateStructure(SUPER, { weights: w, startYears: props.years, start: props.start, yearly: props.yearly }).net
  return { ter: noHedge - base, hedge: actual - noHedge }
})
const edoPct = computed(() => Math.round(props.weights.edo * 100))
const marketPct = computed(() => 100 - edoPct.value)
const signed = (v) => (v > 0 ? '+' : '') + kpln(v)

// Досрочное закрытие IKZE с EDO одним годом (без других доходов по шкале)
const ikzeClose = computed(() => {
  const r = by.value['alior-ikze']?.r
  const amount = r ? r.pots.filter((p) => p.type === 'ikze').reduce((a, p) => a + p.value, 0) : 0
  const tax = skalaTax(amount)
  return { amount, tax, rate: amount > 0 ? tax / amount : 0 }
})

// IKZE «на пальцах»: 100 zł до налога, актив вырос в GROWTH раз
const GROWTH = 1.6
const example = computed(() => {
  const r = rateEff.value
  const ike = 100 * (1 - r) * GROWTH
  const ikze = 100 * GROWTH * (1 - TARIFF.ikzeExit)
  return { tax: 100 * r, ikeIn: 100 * (1 - r), ike, ikzeGross: 100 * GROWTH, exit: 100 * GROWTH * TARIFF.ikzeExit, ikze, edge: ikze / ike - 1 }
})
const zl1 = (v) => v.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' zł'
const rateBtn = (r) => String(+(r * 100).toFixed(1)).replace('.', ',') + '%'
</script>

<template>
  <div class="card">
    <div class="chart-title">
      <h3>Сколько останется на руках</h3>
    </div>
    <div class="controls">
      <label class="check">
        <input v-model="opts.ikze" type="checkbox" />
        Рассмотреть IKZE
      </label>
      <template v-if="opts.ikze">
        <div class="seg" role="radiogroup" aria-label="Форма налогообложения">
          <button
            v-for="r in [
              { key: 'ryczalt', label: 'Ryczałt' },
              { key: 'skala', label: 'Шкала (zasady ogólne)' },
            ]"
            :key="r.key"
            type="button"
            role="radio"
            :aria-checked="opts.regime === r.key"
            :class="{ active: opts.regime === r.key }"
            @click="opts.regime = r.key"
          >
            {{ r.label }}
          </button>
        </div>
        <div v-if="opts.regime === 'ryczalt'" class="seg" role="radiogroup" aria-label="Ставка ryczałtu">
          <button
            v-for="r in RYCZALT_RATES"
            :key="r"
            type="button"
            role="radio"
            :aria-checked="opts.rate === r"
            :class="{ active: opts.rate === r }"
            @click="opts.rate = r"
          >
            {{ rateBtn(r) }}
          </button>
        </div>
        <label v-else class="income small">
          Доход в год
          <input v-model.number="opts.income" type="number" min="0" step="5000" inputmode="numeric" />
          zł
        </label>
      </template>
    </div>
    <p class="small muted" style="margin: 8px 0 14px">
      <template v-if="opts.ikze">{{ regimeNote }}</template>
      <template v-else>IKZE не учитывается: сравниваются только IKE, OKI и обычные счета, никаких вычетов.</template>
    </p>
    <p class="small muted" style="margin-bottom: 14px">
      Те же взносы ({{ pln(start) }} на старте, затем {{ pln(yearly) }} в год<template v-if="yearly > LIMITS_2027.ike"> — больше лимита
      IKE {{ pln(LIMITS_2027.ike) }}, излишек уходит на обычный счёт</template><template v-else-if="yearly > 0"> — целиком помещается в
      лимит IKE {{ pln(LIMITS_2027.ike) }}</template>) и те же котировки {{ startYear }}–2026, но с комиссиями, сборами и налогами каждого
      варианта. Итог — если в ноябре 2026 всё продать и вывести (условия IKE/IKZE по возрасту считаем выполненными).
      Шкала начинается с {{ kpln(axisMin) }} zł.
    </p>
    <details class="why-providers">
      <summary>Почему в расчёте именно PKO и Alior?</summary>
      <p>Это не реклама, а два разных способа собрать такой портфель в Польше.</p>
      <p>
        <b>PKO BP — единственный, кто даёт держать EDO в пенсионных обёртках.</b> На официальном сайте розничных
        гособлигаций IKE-Obligacje и IKZE-Obligacje ведёт только PKO BP — у банка фактически монополия на розничные
        гособлигации внутри IKE и IKZE. Поэтому PKO Super IKE — единственный вариант «всё в одном» (EDO + ETF с Варшавской
        биржи), а PKO IKZE-Obligacje — единственный способ положить EDO в IKZE.
      </p>
      <p>
        <b>Alior — пример выгодного брокера для зарубежных ETF.</b> На его месте в таблице могли бы стоять XTB, BOŚ или
        mBank. Alior взят как ориентир на конец 2026 года: сейчас у него одно из лучших сочетаний условий для таких покупок —
        0 zł за обслуживание, 0% комиссии на ETF по акции до конца 2027 года (дальше {{ (TARIFF.alior.commission * 100).toFixed(2).replace('.', ',') }}%,
        но не меньше 5 EUR за сделку — расчёт это учитывает) и мультивалютные счета с доступом к иностранным биржам.
      </p>
      <p>
        Смысл сравнения не в названиях банков, а в компромиссе: максимальная простота и EDO без налога на одном счёте (PKO)
        против дешёвых мировых ETF с выносом облигаций на отдельный счёт (Alior или его аналоги).
      </p>
    </details>
    <div class="bars">
      <div class="bar-row ideal">
        <span class="lbl">Без налогов и комиссий (верх страницы)</span>
        <span class="track"><span class="fill" :style="{ width: barW(ideal) }" /></span>
        <span class="val num">{{ pln(ideal) }}</span>
        <span class="diff num muted small">—</span>
      </div>
      <div v-for="x in sorted" :key="x.key" class="bar-row" :class="{ best: x.key === best.key }">
        <span class="lbl">{{ x.name }}</span>
        <span class="track"><span class="fill" :style="{ width: barW(x.r.net) }" /></span>
        <span class="val num">{{ pln(x.r.net) }}</span>
        <span class="diff num small" :class="x.vsIdeal < 0 ? 'neg' : 'pos'">{{ x.vsIdeal > 0 ? '+' : '' }}{{ kpln(x.vsIdeal) }}</span>
      </div>
    </div>

    <div class="table-scroll" style="margin-top: 18px">
      <table>
        <thead>
          <tr>
            <th>Структура</th>
            <th>На руки</th>
            <th>Комиссии и сборы</th>
            <th>Налоги</th>
            <th v-if="opts.ikze">Вычет IKZE</th>
            <th>Против Super IKE</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="x in results" :key="x.key" :class="{ chosen: accountChoice.structure === x.key }">
            <td>
              <button
                type="button"
                class="pick"
                :class="{ on: accountChoice.structure === x.key }"
                :aria-pressed="accountChoice.structure === x.key"
                :title="accountChoice.structure === x.key ? 'Снять выбор' : 'Считать пенсионный блок по этому варианту'"
                @click="choose(x.key)"
              >
                <span class="dot" aria-hidden="true"></span>{{ x.name }}
              </button>
            </td>
            <td><b>{{ pln(x.r.net) }}</b></td>
            <td :title="`брокер ${pln(x.r.cost.commissions)}, валюта ${pln(x.r.cost.fx)}, ведение счетов ${pln(x.r.cost.accountFees)}, выкуп EDO ${pln(x.r.cost.edoRedeem)}`">
              {{ pln(x.r.costsTotal) }}
            </td>
            <td :title="`Белка ${pln(x.r.tax.belka)}, OKI ${pln(x.r.tax.oki)}, при выводе ${pln(x.r.tax.exit)}`">
              {{ x.r.taxTotal > 0.5 ? pln(x.r.taxTotal) : '0 zł' }}
            </td>
            <td v-if="opts.ikze">{{ x.r.refunds > 0.5 ? '+' + pln(x.r.refunds) : '—' }}</td>
            <td :class="x.vsSuper > 0.5 ? 'pos' : x.vsSuper < -0.5 ? 'neg' : ''">
              {{ Math.abs(x.vsSuper) < 0.5 ? '—' : (x.vsSuper > 0 ? '+' : '') + pln(x.vsSuper) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="small muted" style="margin-top: 10px">
      <template v-if="chosenStructure">
        Выбран вариант «{{ chosenStructure.name }}» — <a href="#pension">пенсионный блок</a> считает по нему: точные
        суммы на каждом счёте, их комиссии, сборы и налоги при выплатах.
      </template>
      <template v-else>
        Отметьте кружком свой вариант в таблице — <a href="#pension">пенсионный блок</a> возьмёт из него точные
        суммы по счетам, комиссии и налоги вместо приблизительного «Где лежат деньги».
      </template>
    </p>
  </div>

  <!-- Плюсы и минусы — того варианта, что отмечен в таблице (или лучшего по сумме, пока ничего не выбрано) -->
  <article v-if="focus" class="card small focus-card" aria-live="polite">
    <p class="small muted focus-label">
      <template v-if="chosenStructure">Выбранный вариант</template>
      <template v-else>Пока ничего не выбрано — показан лучший по сумме на руки. Отметьте свой вариант в таблице, и здесь будут его плюсы и минусы</template>
    </p>
    <div class="focus-head">
      <h3>{{ focus.name }}</h3>
      <b class="num">{{ pln(focus.r.net) }}</b>
    </div>
    <ul class="accts">
      <li v-for="a in focus.accounts" :key="a">{{ a }}</li>
    </ul>
    <div class="pc">
      <div>
        <span class="pc-h pos">Плюсы</span>
        <ul>
          <li v-for="p in focus.pros" :key="p">{{ p }}</li>
        </ul>
      </div>
      <div>
        <span class="pc-h neg">Минусы</span>
        <ul>
          <li v-for="c in focus.cons" :key="c">{{ c }}</li>
        </ul>
      </div>
    </div>
  </article>

  <!-- Навигация по шагам до длинной справочной части: её можно не читать -->
  <slot name="nav" />

  <div class="card small takeaways" style="margin-top: 16px">
    <h3>Выводы</h3>
    <p class="verdict">
      <b>При этих настройках лучше всего — {{ best.name }}</b>:
      <template v-if="best.key === 'superike'">он и самый простой.</template>
      <template v-else>{{ best.vsSuper > 0 ? '+' : '' }}{{ pln(best.vsSuper) }} против PKO Super IKE за {{ yearsLabel }} ({{ pct(best.vsSuper / by.superike.r.net, true) }}).</template>
    </p>
    <p>
      <b>Главное — налоги, а не комиссии.</b> Комиссии и сборы во всех вариантах — {{ kpln(Math.min(...results.map((x) => x.r.costsTotal))) }}–{{
        kpln(Math.max(...results.map((x) => x.r.costsTotal)))
      }}
      zł за {{ yearsLabel }}. А без IKE налог Белки забирает {{ kpln(by.taxable.r.taxTotal) }} zł. Любой вариант с IKE уже
      решает 90% задачи.
    </p>
    <p>
      <b>PKO Super IKE</b> теряет около {{ kpln(ideal - by.superike.r.net) }} zł против портфеля без налогов и комиссий. Сборы
      и комиссии — {{ kpln(by.superike.r.costsTotal) }} zł; сбор 0,1% от EDO растёт с портфелем: сейчас около
      {{ pln(TARIFF.superIke.fixedYear + TARIFF.superIke.edoPctYear * by.superike.r.edoFinal) }} в год. Остальное — сами
      ETF на GPW: более высокий TER у PZU ETF ({{ signed(gpwEffect.ter) }} zł) и PLN-хедж ({{ signed(gpwEffect.hedge) }} zł).
      Эффект хеджа — дело случая: он зависит от курса на дату выхода. В ноябре 2026 доллар подорожал, и хедж
      проиграл; в другие годы хеджированный MSCI World был то на 12% хуже, то на 21% лучше открытого.
    </p>
    <template v-if="opts.ikze">
      <p>
        <b>IKZE для EDO</b> при вычете {{ rateLabel }} даёт {{ by['alior-ikze'].vsSuper >= 0 ? '+' : '' }}{{ pln(by['alior-ikze'].vsSuper) }}
        против Super IKE. Сам по себе обмен «{{ rateLabel }} налога сейчас на 10% при выводе» даёт
        {{ pct(example.edge, true) }} от суммы в IKZE (пример ниже).
        <template v-if="rateEff > 0 && by['alior-ikze'].vsSuper > 0">
          Остальное — потому что сэкономленный налог вкладывается во весь портфель, где {{ marketPct }}% — ETF и золото, а 10% при выводе
          платятся только с EDO: налог отложен на медленный актив, а сэкономленное работает в быстром. Это сработало,
          потому что акции за 15 лет обогнали EDO; если не обгонят — останется только {{ pct(example.edge, true) }}.
        </template>
        Деньги в IKZE заблокированы до 65 лет, и это не мелочь: частями раньше их не снять, только закрыть счёт
        целиком (zwrot), и тогда вся сумма за один год идёт в доход по шкале PIT. Закрыть IKZE на
        {{ kpln(ikzeClose.amount) }} zł стоит {{ kpln(ikzeClose.tax) }} zł налога ({{ pct(ikzeClose.rate) }}) против 10% после 65.
        Вся выгода выше — только если до 65 хватит денег с других счетов; что будет при раннем выходе — в
        <a href="#pension">пенсионном блоке</a>.
      </p>
      <div class="example">
        <h4>IKZE на пальцах: 100 zł до налога, вычет {{ rateLabel }}, актив вырос в {{ String(GROWTH).replace('.', ',') }} раза</h4>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th></th>
                <th>В IKE</th>
                <th>В IKZE</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Вложено</td>
                <td>{{ zl1(example.ikeIn) }}<span class="muted"> (налог {{ zl1(example.tax) }})</span></td>
                <td>100 zł<span class="muted"> (налог 0)</span></td>
              </tr>
              <tr>
                <td>Через годы</td>
                <td>{{ zl1(example.ike) }}</td>
                <td>{{ zl1(example.ikzeGross) }}</td>
              </tr>
              <tr>
                <td>Налог 10% при выводе</td>
                <td>0 zł</td>
                <td>{{ zl1(example.exit) }}</td>
              </tr>
              <tr>
                <td><b>На руки</b></td>
                <td><b>{{ zl1(example.ike) }}</b></td>
                <td :class="example.edge > 0.0005 ? 'pos' : example.edge < -0.0005 ? 'neg' : ''">
                  <b>{{ zl1(example.ikze) }}</b> {{ pct(example.edge, true) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="muted" style="margin-top: 6px">
          10% «со всей выросшей суммы» — это те же 10% от взноса, просто выросшие вместе с деньгами. Поэтому на деле
          сравниваются {{ zl1(example.ikeIn) }} против 90 zł, и результат не зависит от роста. Граница — вычет 10%:
          ryczałt 8,5% — минус, 12% — пара процентов, порог 32% на шкале — много.
        </p>
      </div>
      <p>
        <b>В IKZE выгоднее класть то, что растёт медленнее.</b> Вариант «Super IKE + Alior IKZE для ETF» даёт
        {{ by['superike-ikze'].vsSuper >= 0 ? '+' : '' }}{{ pln(by['superike-ikze'].vsSuper) }} против Super IKE и
        {{ pln(by['superike-ikze'].r.net - by['alior-ikze'].r.net) }} против IKZE с EDO. Вычет одинаково считается со
        взноса, а 10% при выводе — со всей выросшей суммы. ETF за 15 лет выросли примерно втрое, поэтому 10% с них
        ({{ kpln(by['superike-ikze'].r.tax.exit) }} zł)
        {{ by['superike-ikze'].r.refunds < 0.5 ? '— чистый минус: вычета нет' : by['superike-ikze'].vsSuper < 0 ? 'съедают больше, чем дал вычет' : 'съедают большую часть выгоды от вычета' }}.
        EDO растут медленнее — и 10% с них меньше ({{ kpln(by['alior-ikze'].r.tax.exit) }} zł).
      </p>
    </template>
    <p>
      <b>OKI для EDO</b> почти не лучше обычного счёта: без налога только первые 25 000 zł, а EDO-часть этого
      портфеля быстро вырастает до сотен тысяч. Сверх лимита — 0,85% в год со стоимости, это сравнимо с Белкой.
      OKI хорош как «подушка»: 20–25 тыс. в EDO, доступные в любой момент.
    </p>
    <p class="muted">
      Расчёт сделан для режима «На входе»: каждый взнос делится {{ edoPct }}/{{ marketPct }} между EDO и ETF.
      <template v-if="weights.europe > 0">
        MSCI Europe на GPW нет: в Super IKE эта доля считается как PZU ETF MSCI World.
      </template>
      <template v-if="by['alior-ikze'] && by['alior-ikze'].r.edoOverflow > 0.5">
        При такой доле EDO не помещается в лимит IKZE: {{ kpln(by['alior-ikze'].r.edoOverflow) }} zł EDO за {{ yearsLabel }}
        куплено на обычный счёт с налогом Белки.
      </template> При двух счетах полная ребалансировка между
      EDO и ETF невозможна — только через распределение взносов, а взнос в IKZE ограничен лимитом. В Super IKE
      ребалансировать можно внутри одного счёта.
    </p>
  </div>

  <div class="facts">
    <article v-for="f in ACCOUNT_FACTS" :key="f.title" class="card small">
      <h3>{{ f.title }}</h3>
      <p style="margin-top: 6px">{{ f.text }}</p>
    </article>
  </div>

  <div class="card small muted" style="margin-top: 16px">
    <p>
      <b>Допущения.</b> Тарифы и законы 2026–2027 применены ко всем 15 годам, как будто действовали всегда. Лимиты
      IKZE в прошлые годы были ниже — здесь используется лимит 2027 (на ryczałcie — для JDG). Сборы и налоги за год
      списываются из следующего взноса, вычет IKZE вкладывается со следующим взносом по тем же долям. Alior: акция
      0 zł — только на первый взнос, дальше 0,29% (мин. ≈21 zł за сделку) и курсовая маржа около 0,2% при покупке и
      продаже. Зарубежные ETF — IWDA (акции мира), CSPX (S&P 500), iShares Physical Gold (золото, TER 0,12%) и iShares Core MSCI Europe (акции Европы, 0,12%); акции Польши — Beta ETF WIG20TR на GPW, без обмена валюты. ETF на GPW, которых 15 лет назад ещё не
      было, смоделированы: PLN-хедж = доходность индекса в долларах плюс разница ставок 3M PLN − USD (FRED/OECD),
      минус TER (PZU MSCI World 0,6%, PZU Gold 0,4%). Спреды бирж и ошибка следования фондов не учтены. Налог OKI —
      0,85% все годы (с 2028 он будет равен 19% ставки NBP, т.е. при низких ставках меньше).
    </p>
    <p style="margin-top: 8px">Источники:</p>
    <ul class="sources">
      <li v-for="s in ACCOUNT_SOURCES" :key="s.url">
        <a :href="s.url" target="_blank" rel="noopener">{{ s.label }}</a>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.controls {
  display: flex;
  align-items: center;
  gap: 10px 14px;
  flex-wrap: wrap;
  margin-top: 10px;
}
.check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  cursor: pointer;
}
.check input {
  width: 16px;
  height: 16px;
  accent-color: var(--series-1);
}
.income {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.income input {
  width: 110px;
  font: inherit;
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
}
.verdict {
  font-size: 15px;
}
.seg {
  display: inline-flex;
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
.why-providers {
  margin: 0 0 14px;
  padding: 10px 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface-2);
  font-size: 14px;
}
.why-providers summary {
  cursor: pointer;
  font-weight: 600;
}
.why-providers p {
  margin: 8px 0 0;
}
.focus-card {
  margin-top: 16px;
  border-left: 3px solid var(--series-1);
}
.focus-label {
  margin: 0 0 4px;
}
.focus-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
}
.bars {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bar-row {
  display: grid;
  grid-template-columns: minmax(150px, 300px) 1fr 110px 70px;
  align-items: center;
  gap: 10px;
  font-size: 14px;
}
.lbl {
  overflow: hidden;
  text-overflow: ellipsis;
}
.track {
  height: 14px;
  background: var(--surface-2);
  border-radius: 4px;
  overflow: hidden;
}
.fill {
  display: block;
  height: 100%;
  border-radius: 4px;
  background: color-mix(in oklab, var(--series-ink) 55%, transparent);
}
.bar-row.best .fill {
  background: var(--series-ink);
}
.bar-row.best .lbl {
  font-weight: 600;
}
.bar-row.ideal .fill {
  background: repeating-linear-gradient(135deg, var(--axis) 0 4px, transparent 4px 8px);
}
.bar-row.ideal .lbl {
  color: var(--text-2);
}
.val,
.diff {
  text-align: right;
}
.takeaways {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.example {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
}
.example h4 {
  margin: 0 0 6px;
  font-size: 14px;
}
.facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: 16px;
  margin-top: 16px;
}
.accts {
  margin: 8px 0 0;
  padding-left: 18px;
  color: var(--text-2);
}
.pc {
  display: grid;
  grid-template-columns: 1fr;
  gap: 8px;
  margin-top: 10px;
}
.pc ul {
  margin: 4px 0 0;
  padding-left: 18px;
}
.pc-h {
  font-weight: 600;
}
.sources {
  margin: 4px 0 0;
  padding-left: 18px;
}
@media (max-width: 640px) {
  .bar-row {
    grid-template-columns: 1fr 96px;
    row-gap: 4px;
  }
  .bar-row .track {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .bar-row .diff {
    display: none;
  }
}
.pick {
  font: inherit;
  color: inherit;
  text-align: left;
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}
.pick .dot {
  flex: none;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1.5px solid var(--text-2);
  position: relative;
  top: 1px;
}
.pick:hover .dot {
  border-color: var(--series-1);
}
.pick.on {
  font-weight: 600;
}
.pick.on .dot {
  border-color: var(--series-1);
  background: radial-gradient(circle, var(--series-1) 0 3px, transparent 3.5px);
}
.pick:focus-visible {
  outline: 2px solid var(--series-1);
  outline-offset: 2px;
}
tr.chosen td {
  background: var(--surface-2);
}
</style>

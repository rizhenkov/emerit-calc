<script setup>
import { computed, ref, watch } from 'vue'
import { STRUCTURES, PIT_RATES, ACCOUNT_FACTS, ACCOUNT_SOURCES, TARIFF } from '../data/accounts.js'
import { simulateStructure } from '../model/accounts.js'
import { pln, pct, kpln } from '../format.js'

const props = defineProps({ ideal: Number })

const STORAGE_KEY = 'portfel.pit'
let saved = null
try {
  saved = Number(localStorage.getItem(STORAGE_KEY))
} catch {}
const pit = ref(PIT_RATES.some((p) => p.value === saved) ? saved : 0.12)
watch(pit, (v) => {
  try {
    localStorage.setItem(STORAGE_KEY, String(v))
  } catch {}
})

const results = computed(() => {
  const rows = STRUCTURES.map((s) => ({ ...s, r: simulateStructure(s, { pit: pit.value }) }))
  const base = rows.find((x) => x.key === 'superike').r.net
  return rows.map((x) => ({ ...x, vsSuper: x.r.net - base, vsIdeal: x.r.net - props.ideal }))
})
const sorted = computed(() => [...results.value].sort((a, b) => b.r.net - a.r.net))
const best = computed(() => sorted.value[0])
const by = computed(() => Object.fromEntries(results.value.map((x) => [x.key, x])))
const maxNet = computed(() => Math.max(props.ideal, ...results.value.map((x) => x.r.net)))
const minNet = computed(() => Math.min(...results.value.map((x) => x.r.net)))
// Ось полос начинается не с нуля, чтобы были видны различия; база подписана
const axisMin = computed(() => Math.floor((minNet.value * 0.9) / 50000) * 50000)
const barW = (v) => ((v - axisMin.value) / (maxNet.value - axisMin.value)) * 100 + '%'
const pitLabel = computed(() => PIT_RATES.find((p) => p.value === pit.value).label)
</script>

<template>
  <div class="card">
    <div class="chart-title">
      <h3>Сколько останется на руках</h3>
      <div class="pit">
        <span class="small muted" id="pit-label">Вычет IKZE по ставке</span>
        <div class="seg" role="radiogroup" aria-labelledby="pit-label">
          <button
            v-for="p in PIT_RATES"
            :key="p.value"
            type="button"
            role="radio"
            :aria-checked="pit === p.value"
            :class="{ active: pit === p.value }"
            :title="p.hint"
            @click="pit = p.value"
          >
            {{ p.label }}
          </button>
        </div>
      </div>
    </div>
    <p class="small muted" style="margin-bottom: 14px">
      Те же взносы 25 000 zł в год и те же котировки 2012–2026, но с комиссиями, сборами и налогами каждого
      варианта. Итог — если в ноябре 2026 всё продать и вывести (условия IKE/IKZE по возрасту считаем выполненными).
      Шкала начинается с {{ kpln(axisMin) }} zł.
    </p>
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
            <th>Возврат PIT</th>
            <th>Против Super IKE</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="x in results" :key="x.key">
            <td>{{ x.name }}</td>
            <td><b>{{ pln(x.r.net) }}</b></td>
            <td :title="`брокер ${pln(x.r.cost.commissions)}, валюта ${pln(x.r.cost.fx)}, ведение счетов ${pln(x.r.cost.accountFees)}, выкуп EDO ${pln(x.r.cost.edoRedeem)}`">
              {{ pln(x.r.costsTotal) }}
            </td>
            <td :title="`Белка ${pln(x.r.tax.belka)}, OKI ${pln(x.r.tax.oki)}, при выводе ${pln(x.r.tax.exit)}`">
              {{ x.r.taxTotal > 0.5 ? pln(x.r.taxTotal) : '0 zł' }}
            </td>
            <td>{{ x.r.refunds > 0.5 ? '+' + pln(x.r.refunds) : '—' }}</td>
            <td :class="x.vsSuper > 0.5 ? 'pos' : x.vsSuper < -0.5 ? 'neg' : ''">
              {{ Math.abs(x.vsSuper) < 0.5 ? '—' : (x.vsSuper > 0 ? '+' : '') + pln(x.vsSuper) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <div class="card small takeaways" style="margin-top: 16px">
    <h3>Выводы</h3>
    <p>
      <b>Главное — налоги, а не комиссии.</b> Комиссии и сборы во всех вариантах — {{ kpln(Math.min(...results.map((x) => x.r.costsTotal))) }}–{{
        kpln(Math.max(...results.map((x) => x.r.costsTotal)))
      }}
      zł за 15 лет. А без IKE налог Белки забирает {{ kpln(by.taxable.r.taxTotal) }} zł. Любой вариант с IKE уже
      решает 90% задачи.
    </p>
    <p>
      <b>PKO Super IKE</b> теряет из-за сборов и комиссий около {{ kpln(ideal - by.superike.r.net) }} zł за 15 лет:
      это цена простоты. Сбор 0,1% от стоимости EDO растёт вместе с портфелем: сейчас это около
      {{ pln(TARIFF.superIke.fixedYear + TARIFF.superIke.edoPctYear * by.superike.r.edoFinal) }} в год при
      {{ kpln(by.superike.r.edoFinal) }} zł в EDO.
    </p>
    <p>
      <b>IKZE для EDO</b> при ставке {{ pitLabel }} даёт {{ by['alior-ikze'].vsSuper >= 0 ? '+' : '' }}{{ pln(by['alior-ikze'].vsSuper) }}
      против Super IKE. Возврат PIT реинвестируется, а 10% при выводе съедают часть выгоды. При 12% IKZE
      выигрывает немного, при 32% — заметно. Но деньги в IKZE заблокированы до 65 лет.
    </p>
    <p>
      <b>В IKZE выгоднее класть то, что растёт медленнее.</b> Вариант «Super IKE + Alior IKZE для ETF» даёт
      {{ by['superike-ikze'].vsSuper >= 0 ? '+' : '' }}{{ pln(by['superike-ikze'].vsSuper) }} против Super IKE и
      {{ pln(by['superike-ikze'].r.net - by['alior-ikze'].r.net) }} против IKZE с EDO. Возврат PIT одинаково
      считается со взноса, а 10% при выводе — со всей выросшей суммы. ETF за 15 лет выросли примерно втрое, поэтому
      10% с них ({{ kpln(by['superike-ikze'].r.tax.exit) }} zł)
      {{ by['superike-ikze'].vsSuper < 0 ? 'съедают больше, чем дал возврат PIT' : 'съедают большую часть выгоды от возврата PIT' }}. EDO растут
      медленнее — и 10% с них меньше ({{ kpln(by['alior-ikze'].r.tax.exit) }} zł).
    </p>
    <p>
      <b>OKI для EDO</b> почти не лучше обычного счёта: без налога только первые 25 000 zł, а EDO-часть этого
      портфеля быстро вырастает до сотен тысяч. Сверх лимита — 0,85% в год со стоимости, это сравнимо с Белкой.
      OKI хорош как «подушка»: 20–25 тыс. в EDO, доступные в любой момент.
    </p>
    <p class="muted">
      Расчёт сделан для режима «На входе» (40/60 каждого взноса). При двух счетах полная ребалансировка между
      EDO и ETF невозможна — только через распределение взносов, а взнос в IKZE ограничен лимитом. В Super IKE
      ребалансировать можно внутри одного счёта.
    </p>
  </div>

  <div class="structs">
    <article v-for="x in results" :key="x.key" class="card small">
      <h3>{{ x.name }}</h3>
      <ul class="accts">
        <li v-for="a in x.accounts" :key="a">{{ a }}</li>
      </ul>
      <div class="pc">
        <div>
          <span class="pc-h pos">Плюсы</span>
          <ul>
            <li v-for="p in x.pros" :key="p">{{ p }}</li>
          </ul>
        </div>
        <div>
          <span class="pc-h neg">Минусы</span>
          <ul>
            <li v-for="c in x.cons" :key="c">{{ c }}</li>
          </ul>
        </div>
      </div>
    </article>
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
      IKZE в прошлые годы были ниже — здесь используется лимит 2027. Сборы и налоги за год списываются из следующего
      взноса, возврат PIT за IKZE вкладывается со следующим взносом по тем же 40/60. Alior — стандартный тариф без
      акции: 0,29% и курсовая маржа около 0,2% при покупке и при продаже. Налог OKI — 0,85% все годы (с 2028 он будет
      равен 19% ставки NBP, т.е. при низких ставках меньше). ETF на GPW считаются с той же доходностью, что IWDA/CSPX
      (TER сопоставимы), спреды биржи и TER золотых ETF не учтены.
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
.pit {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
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
.structs,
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
</style>

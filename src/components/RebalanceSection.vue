<script setup>
import { computed } from 'vue'
import EChart from './EChart.vue'
import { useTheme, baseChart, timeAxis, valueAxis } from '../composables/theme.js'
import { MODES, portfolioXirr, maxDrawdown, annualVolatility } from '../model/portfolio.js'
import { pln, pct, monthLabel, yearsWord } from '../format.js'

const props = defineProps({ sims: Object })
const mode = defineModel({ type: String, required: true })
const t = useTheme()

const LINE = { none: 'dotted', contrib: 'dashed', full: 'solid' }
const target = computed(() => props.sims.none.weights.edo)
const years = computed(() => props.sims.none.years)
const pct0 = (v) => Math.round(v * 100) + '%'

const rows = computed(() =>
  MODES.map((m) => {
    const s = props.sims[m.key]
    const last = s.total.length - 1
    return {
      ...m,
      final: s.total[last],
      xirr: portfolioXirr(s),
      vol: annualVolatility(s.twr),
      mdd: maxDrawdown(s.twr).value,
      worst: Math.min(...s.twr.slice(12).map((v, i) => v / s.twr[i] - 1)),
      edoShare: s.values.edo[last] / s.total[last],
      sold: s.totalSold,
      fees: s.totalFees,
    }
  }),
)
const byKey = computed(() => Object.fromEntries(rows.value.map((r) => [r.key, r])))

const option = computed(() => {
  void t.version
  const base = baseChart(t)
  const months = props.sims.none.months
  return {
    ...base,
    tooltip: {
      ...base.tooltip,
      formatter: (ps) =>
        `<div style="min-width:200px"><div style="margin-bottom:4px">${monthLabel(months[ps[0].dataIndex])} · доля EDO</div>` +
        ps
          .map((p) => `<div style="display:flex;justify-content:space-between;gap:16px"><span>${p.seriesName}</span><b>${pct(p.value)}</b></div>`)
          .join('') +
        '</div>',
    },
    xAxis: timeAxis(t, months),
    yAxis: { ...valueAxis(t, (v) => Math.round(v * 100) + '%'), scale: true },
    series: [
      ...MODES.map((m) => {
        const s = props.sims[m.key]
        const active = m.key === mode.value
        return {
          name: m.label,
          type: 'line',
          symbol: 'none',
          z: active ? 10 : 2,
          lineStyle: { color: t['series-1'], width: active ? 2.5 : 1.5, type: LINE[m.key], opacity: active ? 1 : 0.55 },
          itemStyle: { color: t['series-1'] },
          data: s.months.map((_, i) => +(s.values.edo[i] / s.total[i]).toFixed(4)),
        }
      }),
      {
        name: 'Цель ' + pct0(target.value),
        type: 'line',
        symbol: 'none',
        silent: true,
        tooltip: { show: false },
        lineStyle: { color: t['text-2'], width: 1, type: [2, 4] },
        data: months.map(() => target.value),
      },
    ],
  }
})

const cost = computed(() => byKey.value.none.final - byKey.value.full.final)
</script>

<template>
  <div class="card">
    <div class="chart-title">
      <h3>Три способа держать баланс</h3>
      <div class="seg" role="radiogroup" aria-label="Режим ребалансировки для всего отчёта">
        <button
          v-for="m in MODES"
          :key="m.key"
          type="button"
          role="radio"
          :aria-checked="mode === m.key"
          :class="{ active: mode === m.key }"
          @click="mode = m.key"
        >
          {{ m.label }}
        </button>
      </div>
    </div>
    <p class="small muted" style="margin: -4px 0 10px">
      Выбранный режим пересчитывает весь отчёт. Можно и нажать на строку таблицы.
    </p>
    
    <div class="table-scroll">
      <table class="modes">
        <thead>
          <tr>
            <th>Режим</th>
            <th>Итог</th>
            <th>XIRR</th>
            <th>Волатильность</th>
            <th>Макс. просадка</th>
            <th>Худшие 12 мес.</th>
            <th>Доля EDO сейчас</th>
            <th>Продано за {{ years }} {{ yearsWord(years) }}</th>
            <th>Комиссии EDO</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in rows"
            :key="r.key"
            :class="{ active: r.key === mode }"
            tabindex="0"
            @click="mode = r.key"
            @keydown.enter="mode = r.key"
          >
            <td><span class="radio" />{{ r.label }}</td>
            <td>{{ pln(r.final) }}</td>
            <td>{{ pct(r.xirr) }}</td>
            <td>{{ pct(r.vol) }}</td>
            <td class="neg">{{ pct(r.mdd) }}</td>
            <td :class="r.worst < 0 ? 'neg' : 'pos'">{{ pct(r.worst, true) }}</td>
            <td>{{ pct(r.edoShare) }}</td>
            <td>{{ r.sold > 0 ? pln(r.sold) : '—' }}</td>
            <td>{{ r.fees > 0 ? pln(r.fees) : '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <div class="grid-2" style="margin-top: 16px">
    <div class="card">
      <div class="chart-title">
        <h3>Доля EDO во времени</h3>
        <div class="legend">
          <span v-for="m in MODES" :key="m.key">
            <i class="line-key" :class="{ dashed: LINE[m.key] === 'dashed' }" :style="{ borderColor: 'var(--series-1)', borderTopStyle: LINE[m.key] }" />{{ m.label }}
          </span>
          <span><i class="line-key dashed" style="border-color: var(--text-2)" />цель {{ pct0(target) }}</span>
        </div>
      </div>
      <EChart :option="option" :height="260" label="Доля EDO в портфеле при трёх режимах ребалансировки" />
    </div>
    <div class="card small takeaways">
      <h3>Что это значит для пенсии</h3>
      <p>
        <b>Цена ребалансировки</b> — около {{ pln(cost) }} итоговой суммы за {{ years }} {{ yearsWord(years) }}: в растущем рынке часть денег
        постоянно уходила из акций в EDO. Это плата за страховку, а не потеря.
      </p>
      <p>
        <b>Что получаем взамен:</b> худшие 12 месяцев {{ pct(byKey.full.worst, true) }} вместо
        {{ pct(byKey.none.worst, true) }}, а доля EDO держится у цели ({{ pct(byKey.full.edoShare) }} вместо
        {{ pct(byKey.none.edoShare) }}). Именно эта доля защищает от обвала прямо перед пенсией.
      </p>
      <p>
        <b>«Без продаж» почти так же хорош:</b> пока взносы заметны на фоне портфеля, они сами подтягивают отстающее.
        Но чем больше портфель, тем слабее эффект: {{ pln(sims.none.yearlyAmount) }} в год не сдвинут миллионный портфель.
      </p>
      <p class="muted">
        Продажи ETF вне IKE/IKZE облагаются налогом Белки 19% с прибыли, поэтому полную ребалансировку выгоднее делать
        внутри IKE. Здесь, как и везде на странице, расчёт до налогов.
      </p>
    </div>
  </div>
</template>

<style scoped>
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
.modes tbody tr {
  cursor: pointer;
}
.modes tbody tr:hover td {
  background: var(--surface-2);
}
.modes tbody tr.active td {
  font-weight: 600;
}
.modes tbody tr:focus-visible {
  outline: 2px solid var(--series-1);
  outline-offset: -2px;
}
.radio {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid var(--axis);
  margin-right: 8px;
  vertical-align: -1px;
}
tr.active .radio {
  border-color: var(--series-1);
  background: radial-gradient(var(--series-1) 0 3px, transparent 3.5px);
}
.takeaways {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
</style>

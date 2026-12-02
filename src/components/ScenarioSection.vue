<script setup>
import { computed } from 'vue'
import EChart from './EChart.vue'
import { useTheme, baseChart, timeAxis, valueAxis } from '../composables/theme.js'
import { simulate, portfolioXirr, maxDrawdown, annualVolatility, weightsLabel } from '../model/portfolio.js'
import { pln, kpln, pct, monthLabel } from '../format.js'

const props = defineProps({ sim: Object })
const t = useTheme()

const SINGLE_DEFS = [
  { key: 'edo', name: '100% EDO', token: 'series-1' },
  { key: 'world', name: '100% MSCI World', token: 'series-2' },
  { key: 'sp500', name: '100% S&P 500', token: 'series-3' },
  { key: 'gold', name: '100% золото', token: 'series-4' },
  { key: 'europe', name: '100% MSCI Europe', token: 'series-5' },
  { key: 'poland', name: '100% Польша WIG20', token: 'series-6' },
]

// «Всё в один актив» от режима ребалансировки не зависит, но зависит от горизонта лет
const singleSims = computed(() =>
  SINGLE_DEFS.map((d) => ({ ...d, sim: simulate({ [d.key]: 1 }, 'none', { startYears: props.sim.years }) })),
)

const scenarios = computed(() => {
  const defs = [
    { key: 'portfolio', name: 'Наш портфель ' + weightsLabel(props.sim.weights), token: 'series-ink', sim: props.sim, width: 3 },
    ...singleSims.value,
  ]
  return defs.map((d) => {
    const mdd = maxDrawdown(d.sim.twr)
    const last = d.sim.total.length - 1
    return {
      ...d,
      final: d.sim.total[last],
      xirr: portfolioXirr(d.sim),
      mdd: mdd.value,
      mddWhen: d.sim.months[mdd.at],
      vol: annualVolatility(d.sim.twr),
      worstYear: Math.min(...d.sim.twr.slice(12).map((v, i) => v / d.sim.twr[i] - 1)),
    }
  })
})

const option = computed(() => {
  void t.version
  const base = baseChart(t)
  const months = props.sim.months
  return {
    ...base,
    tooltip: {
      ...base.tooltip,
      formatter: (ps) => {
        const i = ps[0].dataIndex
        const rows = [...ps]
          .sort((a, b) => b.value - a.value)
          .map(
            (p) =>
              `<div style="display:flex;justify-content:space-between;gap:16px"><span>${p.marker}${p.seriesName}</span><b>${pln(p.value)}</b></div>`,
          )
          .join('')
        return `<div style="min-width:240px"><div style="margin-bottom:4px">${monthLabel(months[i])}</div>${rows}</div>`
      },
    },
    xAxis: timeAxis(t, months),
    yAxis: valueAxis(t, (v) => kpln(v)),
    series: scenarios.value.map((s) => ({
      name: s.name,
      type: 'line',
      symbol: 'none',
      z: s.key === 'portfolio' ? 10 : 2,
      lineStyle: { color: t[s.token], width: s.width || 1.75 },
      itemStyle: { color: t[s.token] },
      endLabel: { show: true, color: t.text, formatter: () => (s.key === 'portfolio' ? 'Портфель' : s.name), fontSize: 11 },
      labelLayout: { moveOverlap: 'shiftY' },
      data: s.sim.total.map((v) => Math.round(v)),
    })),
    grid: { ...base.grid, right: 110 },
  }
})
</script>

<template>
  <div class="card">
    <div class="chart-title">
      <h3>Те же взносы — разные стратегии</h3>
      <div class="legend">
        <span v-for="s in scenarios" :key="s.key">
          <i class="line-key" :style="{ borderColor: `var(--${s.token})`, borderTopWidth: (s.width || 2) + 'px' }" />{{ s.name }}
        </span>
      </div>
    </div>
    <EChart :option="option" :height="380" label="Сравнение портфеля с вложением всего в один актив" />
    <div class="table-scroll" style="margin-top: 12px">
      <table>
        <thead>
          <tr>
            <th>Стратегия</th>
            <th>Итог</th>
            <th>Доходность, % год. (XIRR)</th>
            <th>Волатильность</th>
            <th>Макс. просадка</th>
            <th>Худшие 12 мес.</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in scenarios" :key="s.key" :style="s.key === 'portfolio' ? 'font-weight:600' : ''">
            <td><i class="swatch" :style="{ background: `var(--${s.token})` }" />{{ s.name }}</td>
            <td>{{ pln(s.final) }}</td>
            <td>{{ pct(s.xirr) }}</td>
            <td>{{ pct(s.vol) }}</td>
            <td :class="s.mdd < -0.001 ? 'neg' : ''">{{ s.mdd < -0.001 ? pct(s.mdd) : '0,0%' }}</td>
            <td :class="s.worstYear < 0 ? 'neg' : ''">{{ pct(s.worstYear, true) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="small muted" style="margin-top: 12px">
      Смысл диверсификации: портфель заработал меньше, чем «всё в S&P 500», но его просадки и худший год в
      разы мягче. Ставка не на максимальную доходность, а на то, чтобы спокойно пережить любой из сценариев ниже.
      Просадки и волатильность — по месячным закрытиям, без учёта взносов.
    </p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import EChart from './EChart.vue'
import { useTheme, baseChart, timeAxis, valueAxis } from '../composables/theme.js'
import { drawdownSeries } from '../model/portfolio.js'
import { pct, monthLabel } from '../format.js'

const props = defineProps({ sim: Object })
const t = useTheme()

const lines = [
  { key: 'sp500', name: 'Акции США (PLN)', token: 'series-3' },
  { key: 'gold', name: 'Золото (PLN)', token: 'series-4' },
  { key: 'portfolio', name: 'Портфель', token: 'series-ink' },
]

const option = computed(() => {
  void t.version
  const s = props.sim
  const base = baseChart(t)
  const src = { portfolio: s.twr, sp500: s.sleeveTwr.sp500, gold: s.sleeveTwr.gold }
  return {
    ...base,
    tooltip: {
      ...base.tooltip,
      formatter: (ps) =>
        `<div style="min-width:200px"><div style="margin-bottom:4px">${monthLabel(s.months[ps[0].dataIndex])}</div>` +
        ps
          .map(
            (p) =>
              `<div style="display:flex;justify-content:space-between;gap:16px"><span>${p.marker}${p.seriesName}</span><b>${pct(p.value)}</b></div>`,
          )
          .join('') +
        '</div>',
    },
    xAxis: timeAxis(t, s.months),
    yAxis: { ...valueAxis(t, (v) => Math.round(v * 100) + '%'), max: 0 },
    series: lines.map((l) => ({
      name: l.name,
      type: 'line',
      symbol: 'none',
      z: l.key === 'portfolio' ? 10 : 2,
      lineStyle: { color: t[l.token], width: l.key === 'portfolio' ? 2.5 : 1.5 },
      itemStyle: { color: t[l.token] },
      areaStyle: l.key === 'portfolio' ? { color: t['series-ink'], opacity: 0.08 } : undefined,
      data: drawdownSeries(src[l.key]).map((v) => +v.toFixed(4)),
    })),
  }
})
</script>

<template>
  <div class="card">
    <div class="chart-title">
      <h3>Просадки от пика</h3>
      <div class="legend">
        <span v-for="l in lines" :key="l.key"><i class="line-key" :style="{ borderColor: `var(--${l.token})` }" />{{ l.name }}</span>
      </div>
    </div>
    <EChart :option="option" :height="280" label="Просадки портфеля, акций США и золота от предыдущего максимума" />
    <p class="small muted" style="margin-top: 8px">
      Насколько каждая часть была ниже своего предыдущего максимума (доходность без учёта взносов). 0% — на
      максимуме. EDO не показаны: у них просадок не бывает.
    </p>
  </div>
</template>

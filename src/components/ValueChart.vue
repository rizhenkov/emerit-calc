<script setup>
import { computed } from 'vue'
import EChart from './EChart.vue'
import { useTheme, baseChart, timeAxis, valueAxis, assetToken } from '../composables/theme.js'
import { ASSETS } from '../model/portfolio.js'
import { pln, kpln, monthLabel } from '../format.js'

const props = defineProps({ sim: Object, inflContrib: Array })
const t = useTheme()
// Показываем только то, что есть в портфеле (доля > 0 или что-то куплено раньше)
const shown = computed(() => ASSETS.filter((a) => props.sim.weights[a.key] > 0 || props.sim.values[a.key].some((v) => v > 0)))

const option = computed(() => {
  void t.version
  const s = props.sim
  const series = shown.value.map((a) => ({
    name: a.name,
    type: 'line',
    stack: 'v',
    symbol: 'none',
    lineStyle: { width: 0 },
    areaStyle: { color: t[assetToken[a.key]], opacity: 0.85 },
    itemStyle: { color: t[assetToken[a.key]] },
    emphasis: { disabled: true },
    data: s.values[a.key].map((v) => Math.round(v)),
  }))
  series.push(
    {
      name: 'Внесено',
      type: 'line',
      step: 'end',
      symbol: 'none',
      lineStyle: { color: t['series-ink'], width: 2 },
      itemStyle: { color: t['series-ink'] },
      data: s.contributed,
    },
    {
      name: 'Внесено с учётом инфляции',
      type: 'line',
      symbol: 'none',
      lineStyle: { color: t['series-ink'], width: 1.5, type: 'dashed' },
      itemStyle: { color: t['series-ink'] },
      data: props.inflContrib.map((v) => Math.round(v)),
    },
  )
  const base = baseChart(t)
  return {
    ...base,
    tooltip: {
      ...base.tooltip,
      formatter: (ps) => {
        const i = ps[0].dataIndex
        const total = s.total[i]
        const rows = ps
          .map(
            (p) =>
              `<div style="display:flex;justify-content:space-between;gap:16px"><span>${p.marker}${p.seriesName}</span><b>${pln(p.value)}</b></div>`,
          )
          .join('')
        return `<div style="min-width:240px"><div style="margin-bottom:4px">${monthLabel(s.months[i])}</div>${rows}<div style="display:flex;justify-content:space-between;margin-top:4px;border-top:1px solid ${t.grid};padding-top:4px"><span>Итого портфель</span><b>${pln(total)}</b></div></div>`
      },
    },
    xAxis: timeAxis(t, s.months),
    yAxis: valueAxis(t, (v) => kpln(v)),
    series,
  }
})
</script>

<template>
  <div class="card">
    <div class="chart-title">
      <h3>Стоимость портфеля, PLN</h3>
      <div class="legend">
        <span v-for="a in shown" :key="a.key"><i class="swatch" :style="{ background: a.color }" />{{ a.name }}</span>
        <span><i class="line-key" style="border-color: var(--series-ink)" />Внесено</span>
        <span><i class="line-key dashed" style="border-color: var(--series-ink)" />Внесено + инфляция PL</span>
      </div>
    </div>
    <EChart :option="option" :height="420" :label="`Стоимость портфеля по активам с ${Number(sim.months[0].slice(0, 4)) + 1} года`" />
    <p class="small muted" style="margin-top: 8px">
      Пунктир — сколько стоили бы взносы, если бы просто сохраняли покупательную способность. Всё, что выше
      пунктира, — реальный заработок сверх польской инфляции.
    </p>
  </div>
</template>

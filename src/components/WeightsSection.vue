<script setup>
import { computed } from 'vue'
import EChart from './EChart.vue'
import { useTheme, baseChart, timeAxis, valueAxis, assetToken } from '../composables/theme.js'
import { ASSETS } from '../model/portfolio.js'
import { pct, pln, monthLabel } from '../format.js'

const props = defineProps({ sim: Object, modeInfo: Object })
const t = useTheme()
// Показываем только то, что есть в портфеле (доля > 0 или что-то куплено раньше)
const shown = computed(() => ASSETS.filter((a) => props.sim.weights[a.key] > 0 || props.sim.values[a.key].some((v) => v > 0)))
const last = computed(() => props.sim.total.length - 1)

const current = computed(() =>
  shown.value.map((a) => ({ ...a, value: props.sim.values[a.key][last.value], share: props.sim.values[a.key][last.value] / props.sim.total[last.value] })),
)

const option = computed(() => {
  void t.version
  const s = props.sim
  const base = baseChart(t)
  return {
    ...base,
    tooltip: {
      ...base.tooltip,
      formatter: (ps) =>
        `<div style="min-width:180px"><div style="margin-bottom:4px">${monthLabel(s.months[ps[0].dataIndex])}</div>` +
        [...ps]
          .reverse()
          .map((p) => `<div style="display:flex;justify-content:space-between;gap:16px"><span>${p.marker}${p.seriesName}</span><b>${pct(p.value)}</b></div>`)
          .join('') +
        '</div>',
    },
    xAxis: timeAxis(t, s.months),
    yAxis: { ...valueAxis(t, (v) => Math.round(v * 100) + '%'), max: 1 },
    series: shown.value.map((a) => ({
      name: a.name,
      type: 'line',
      stack: 'w',
      symbol: 'none',
      lineStyle: { width: 1, color: t.surface },
      areaStyle: { color: t[assetToken[a.key]], opacity: 0.9 },
      itemStyle: { color: t[assetToken[a.key]] },
      data: s.months.map((_, i) => +(s.values[a.key][i] / s.total[i]).toFixed(4)),
    })),
  }
})
</script>

<template>
  <div class="grid-2">
    <div class="card">
      <h3 style="margin-bottom: 12px">Сейчас и цель</h3>
      <div v-for="a in current" :key="a.key" class="w-row">
        <div class="w-top">
          <span><i class="swatch" :style="{ background: a.color }" />{{ a.name }}</span>
          <span class="num"><b>{{ pct(a.share) }}</b> <span class="muted small">цель {{ Math.round(sim.weights[a.key] * 100) }}%</span></span>
        </div>
        <div class="w-track">
          <div class="w-fill" :style="{ width: a.share * 100 + '%', background: a.color }" />
          <div class="w-target" :style="{ left: sim.weights[a.key] * 100 + '%' }" title="Целевой вес" />
        </div>
        <div class="small muted num">{{ pln(a.value) }}</div>
      </div>
      <p class="small muted" style="margin-top: 12px">
        <b>«{{ modeInfo.label }}»:</b> {{ modeInfo.text }} Вертикальная черта — целевой вес. Доли показаны на
        конец ноября: за 11 месяцев с последнего январского взноса они уже успели немного сместиться.
      </p>
    </div>
    <div class="card">
      <div class="chart-title">
        <h3>Как дрейфовали доли</h3>
        <div class="legend">
          <span v-for="a in shown" :key="a.key"><i class="swatch" :style="{ background: a.color }" />{{ a.name }}</span>
        </div>
      </div>
      <EChart :option="option" :height="300" label="Доли активов в портфеле во времени" />
    </div>
  </div>
</template>

<style scoped>
.w-row {
  margin-bottom: 14px;
}
.w-top {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 14px;
}
.w-track {
  position: relative;
  height: 10px;
  background: var(--surface-2);
  border-radius: 5px;
  margin: 6px 0 4px;
}
.w-fill {
  height: 100%;
  border-radius: 5px;
}
.w-target {
  position: absolute;
  top: -4px;
  bottom: -4px;
  width: 2px;
  margin-left: -1px;
  background: var(--text);
}
</style>

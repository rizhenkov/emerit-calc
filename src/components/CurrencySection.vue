<script setup>
import { computed } from 'vue'
import EChart from './EChart.vue'
import { useTheme, baseChart, timeAxis, valueAxis } from '../composables/theme.js'
import { PRICES_PLN, CONTRIBUTION_IDX, MAX_YEARS, correlation } from '../model/portfolio.js'
import { MARKET } from '../data/market.js'
import { pct, monthLabel } from '../format.js'

const props = defineProps({ years: { type: Number, default: 15 } })
const t = useTheme()
const idx = (arr) => arr.map((v) => +((v / arr[0]) * 100).toFixed(1))

const offset = computed(() => CONTRIBUTION_IDX[MAX_YEARS - Math.min(MAX_YEARS, Math.max(1, Math.round(props.years)))])
const months = computed(() => MARKET.months.slice(offset.value))
const spUsd = computed(() => idx(MARKET.sp500Usd.slice(offset.value)))
const spPln = computed(() => idx(PRICES_PLN.sp500.slice(offset.value)))
const usd = computed(() => MARKET.usdPln.slice(offset.value))
const corrUsd = computed(() => correlation(MARKET.sp500Usd.slice(offset.value), usd.value))

const option = computed(() => {
  void t.version
  const base = baseChart(t)
  return {
    ...base,
    tooltip: { ...base.tooltip, valueFormatter: (v) => v.toFixed(0) },
    xAxis: timeAxis(t, months.value),
    yAxis: valueAxis(t, (v) => v),
    series: [
      { name: 'Акции США в USD', data: spUsd.value, lineStyle: { color: t['neutral-line'], width: 1.75, type: 'dashed' }, itemStyle: { color: t['neutral-line'] } },
      { name: 'Акции США в PLN', data: spPln.value, lineStyle: { color: t['series-3'], width: 2.25 }, itemStyle: { color: t['series-3'] } },
    ].map((s) => ({ ...s, type: 'line', symbol: 'none' })),
  }
})

const fxOption = computed(() => {
  void t.version
  const base = baseChart(t)
  return {
    ...base,
    tooltip: {
      ...base.tooltip,
      formatter: (ps) => `${monthLabel(months.value[ps[0].dataIndex])}<br/>${ps[0].marker}USD/PLN <b>${ps[0].value.toFixed(2)}</b>`,
    },
    xAxis: timeAxis(t, months.value),
    yAxis: { ...valueAxis(t, (v) => v.toFixed(1)), scale: true },
    series: [{ name: 'USD/PLN', type: 'line', symbol: 'none', data: usd.value, lineStyle: { color: t['series-ink'], width: 1.75 }, itemStyle: { color: t['series-ink'] } }],
  }
})
</script>

<template>
  <div class="grid-2">
    <div class="card">
      <div class="chart-title">
        <h3 title="Индекс S&P 500">Акции США: в долларах и в злотых</h3>
        <div class="legend">
          <span><i class="line-key dashed" style="border-color: var(--neutral-line)" />в USD</span>
          <span><i class="line-key" style="border-color: var(--series-3)" />в PLN</span>
        </div>
      </div>
      <EChart :option="option" :height="280" :label="`Акции США (индекс S&P 500) в долларах и в злотых, ${monthLabel(months[0])} = 100`" />
      <p class="small muted" style="margin-top: 8px">Декабрь {{ months[0].slice(0, 4) }} = 100. Разница между линиями — чистый эффект курса.</p>
    </div>
    <div class="card">
      <div class="chart-title">
        <h3>Курс USD/PLN</h3>
        <span class="small muted">выше — злотый слабее</span>
      </div>
      <EChart :option="fxOption" :height="280" label="Курс доллара к злотому" />
      <p class="small muted" style="margin-top: 8px">
        Корреляция месячных изменений акций США в долларах и курса USD/PLN: <b class="num">{{ corrUsd.toFixed(2).replace('.', ',') }}</b>.
        Отрицательная — значит, когда американский рынок падает, доллар чаще дорожает к злотому и гасит часть
        падения. Но это тенденция, а не закон (см. «Пошлины 2025»).
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import EChart from './EChart.vue'
import { useTheme, baseChart, valueAxis } from '../composables/theme.js'
import { calendarReturns, edoLadder } from '../model/portfolio.js'
import { EDO_SERIES, CPI_NOV } from '../data/edo.js'
import { pln, pct, pctRaw } from '../format.js'

const props = defineProps({ sim: Object })
const t = useTheme()

const yearly = computed(() => calendarReturns(props.sim.sleeveTwr.edo))
const ladder = computed(() => edoLadder(props.sim))
const skipped = computed(() => {
  const bought = new Set(ladder.value.map((l) => l.bought))
  return yearly.value.map((y) => y.year).filter((y) => !bought.has(y))
})

const option = computed(() => {
  void t.version
  const base = baseChart(t)
  const ys = yearly.value
  return {
    ...base,
    tooltip: {
      ...base.tooltip,
      axisPointer: { type: 'shadow', shadowStyle: { color: t.grid, opacity: 0.4 } },
      valueFormatter: (v) => v.toFixed(1) + '%',
    },
    xAxis: {
      type: 'category',
      data: ys.map((y) => (y.ytd ? y.year + '*' : String(y.year))),
      axisLine: { lineStyle: { color: t.axis } },
      axisTick: { show: false },
      axisLabel: { color: t['text-2'] },
    },
    yAxis: valueAxis(t, (v) => v + '%'),
    series: [
      {
        name: 'Инфляция PL (ноябрь г/г)',
        type: 'bar',
        barGap: '10%',
        itemStyle: { color: t['neutral-line'], borderRadius: [4, 4, 0, 0] },
        data: ys.map((y) => CPI_NOV[y.year]),
      },
      {
        name: 'Доходность EDO-части',
        type: 'bar',
        itemStyle: { color: t['series-1'], borderRadius: [4, 4, 0, 0] },
        data: ys.map((y) => +(y.r * 100).toFixed(2)),
      },
    ],
  }
})
</script>

<template>
  <div class="grid-2">
    <div class="card">
      <div class="chart-title">
        <h3>EDO против инфляции</h3>
        <div class="legend">
          <span><i class="swatch" style="background: var(--neutral-line)" />Инфляция PL</span>
          <span><i class="swatch" style="background: var(--series-1)" />EDO-часть портфеля</span>
        </div>
      </div>
      <EChart :option="option" :height="300" label="Годовая доходность EDO против инфляции в Польше" />
      <p class="small muted" style="margin-top: 8px">
        Лаг индексации: в 2022 инфляция была 17,5%, а EDO дали меньше — ставка на год фиксируется по прошлой
        инфляции. Зато в 2023 EDO догнали: большинство серий получили 18,5–19% (17,5% инфляции + маржа).
        На длинной дистанции EDO обгоняют инфляцию примерно на маржу, но не в каждый отдельный год.
      </p>
    </div>
    <div class="card">
      <div class="chart-title">
        <h3>Лестница EDO сейчас</h3>
        <span class="small muted">{{ sim.mode === 'none' ? `каждый январь ${Math.round(sim.weights.edo * 100)}% взноса` : 'сколько EDO куплено в каждом январе' }}</span>
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Куплено</th>
              <th>Серия сейчас</th>
              <th>Год</th>
              <th>Ставка сейчас</th>
              <th>Куплено на</th>
              <th>Стоит сейчас</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="l in ladder" :key="l.bought">
              <td>янв {{ l.bought }}</td>
              <td>
                {{ EDO_SERIES[l.seriesYear].code }}
                <span v-if="l.rolled" class="small muted" title="Через 10 лет погашена и реинвестирована">↻</span>
              </td>
              <td>{{ l.period }}/10</td>
              <td>{{ pct(l.rate) }}</td>
              <td>{{ pln(l.amount) }}</td>
              <td>
                {{ pln(l.value) }}
                <span v-if="l.soldShare > 0.001" class="small muted" title="Часть выкуплена досрочно при ребалансировке">
                  (−{{ Math.round(l.soldShare * 100) }}% продано)
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="small muted" style="margin-top: 8px">
        ↻ — облигация погашена через 10 лет, вся сумма с процентами вложена в новую январскую серию. Маржа
        сверх инфляции: от 1,0% (серии 2021–2022) до 3,0% (2011–2012<template v-if="ladder.some((l) => l.bought <= 2004)">; 2002–2004 экстраполированы по марже 3,5% первой серии EDO1014</template>).
        Текущая ставка = инфляция ноября {{ yearly.at(-1).year - 1 }} ({{ pctRaw(CPI_NOV[yearly.at(-1).year - 1]) }}) + маржа серии.
        <template v-if="skipped.length">
          В {{ skipped.join(', ') }} EDO не покупались: их доля и так была выше цели, весь взнос ушёл в другие части.
        </template>
      </p>
    </div>
  </div>
</template>

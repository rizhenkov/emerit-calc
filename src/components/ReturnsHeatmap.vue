<script setup>
import { computed } from 'vue'
import { calendarReturns, ASSETS } from '../model/portfolio.js'
import { pct } from '../format.js'

const props = defineProps({ sim: Object })

const rows = computed(() => {
  const r = [{ key: 'portfolio', name: 'Портфель', color: 'var(--series-ink)', data: calendarReturns(props.sim.twr) }]
  for (const a of ASSETS) {
    // Части, которых нет в портфеле, показываем по цене — для сравнения
    if (a.key === 'edo' && !(props.sim.weights.edo > 0)) continue
    const outside = !(props.sim.weights[a.key] > 0)
    r.push({ key: a.key, name: a.name + (outside ? ' (вне портфеля)' : ''), color: a.color, data: calendarReturns(props.sim.sleeveTwr[a.key]) })
  }
  return r
})
const years = computed(() => rows.value[0].data)
const redYears = computed(() => rows.value[0].data.filter((y) => y.r < 0))
const yearsWord = (n) => (n === 1 ? 'год' : n < 5 ? 'года' : 'лет')

// Дивергентная шкала: красный ← серый → синий, насыщенность по модулю (кап 40%)
function cellStyle(r) {
  const k = Math.min(Math.abs(r) / 0.4, 1)
  const pole = r >= 0 ? 'var(--div-pos)' : 'var(--div-neg)'
  const mix = Math.round(12 + k * 78)
  return {
    background: `color-mix(in oklab, ${pole} ${mix}%, var(--div-mid))`,
    color: mix > 55 ? '#fff' : 'var(--text)',
  }
}
</script>

<template>
  <div class="card">
    <div class="chart-title">
      <h3>Доходность по годам, в PLN</h3>
      <span class="small muted">синий — рост, красный — падение; {{ years.at(-1).year }} — с начала года</span>
    </div>
    <div class="table-scroll">
      <table class="heat">
        <thead>
          <tr>
            <th></th>
            <th v-for="y in years" :key="y.year">{{ y.year }}<span v-if="y.ytd">*</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.key">
            <td><i class="swatch" :style="{ background: row.color }" />{{ row.name }}</td>
            <td v-for="c in row.data" :key="c.year" class="cell" :style="cellStyle(c.r)" :title="`${row.name}, ${c.year}: ${pct(c.r, true)}`">
              {{ (c.r * 100).toFixed(0) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="small muted" style="margin-top: 8px">
      В 2022, когда акции в PLN потеряли около 12%, EDO и золото дали по +7–8%. В 2013, когда золото упало на 30%,
      акции выросли на 25–31%. Части портфеля редко проваливаются одновременно — поэтому у портфеля за 15 лет
      <template v-if="redYears.length">
        всего {{ redYears.length }} «красный» {{ yearsWord(redYears.length) }}:
        {{ redYears.map((y) => `${y.year} (${pct(y.r, true)})`).join(', ') }}.
      </template>
      <template v-else>нет ни одного «красного» года.</template>
    </p>
  </div>
</template>

<style scoped>
.heat td.cell {
  text-align: center;
  font-size: 13px;
  min-width: 44px;
  border-bottom: 2px solid var(--surface);
  border-left: 2px solid var(--surface);
  border-radius: 4px;
}
.heat th {
  text-align: center;
}
</style>

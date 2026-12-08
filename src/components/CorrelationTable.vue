<script setup>
import { computed } from 'vue'
import { ASSETS, correlation } from '../model/portfolio.js'

const props = defineProps({ sim: Object })

const series = computed(() => props.sim.sleeveTwr)
// Если части нет в портфеле (например, EDO = 0%), корреляция не определена
const corr = (a, b) => {
  const c = correlation(series.value[a], series.value[b])
  return Number.isFinite(c) ? c : null
}

function style(c) {
  const k = Math.min(Math.abs(c), 1)
  const pole = c >= 0 ? 'var(--div-pos)' : 'var(--div-neg)'
  const mix = Math.round(8 + k * 82)
  return { background: `color-mix(in oklab, ${pole} ${mix}%, var(--div-mid))`, color: mix > 55 ? '#fff' : 'var(--text)' }
}
const fmt = (c) => c.toFixed(2).replace('.', ',')
</script>

<template>
  <div class="card">
    <h3>Корреляция месячных доходностей в PLN</h3>
    <div class="table-scroll" style="margin-top: 10px">
      <table class="corr">
        <thead>
          <tr>
            <th></th>
            <th v-for="b in ASSETS" :key="b.key">{{ b.name }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="a in ASSETS" :key="a.key">
            <td><i class="swatch" :style="{ background: a.color }" />{{ a.name }}</td>
            <td v-for="b in ASSETS" :key="b.key" :style="corr(a.key, b.key) === null ? {} : style(corr(a.key, b.key))">
              {{ corr(a.key, b.key) === null ? '—' : fmt(corr(a.key, b.key)) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="small muted" style="margin-top: 8px">
      1 — двигаются одинаково, 0 — независимо. Акции США и акции мира — почти одно и то же (≈0,97): это
      диверсификация по названию, а не по сути. Настоящие «разные» активы — золото и EDO: их корреляция с
      акциями около нуля.
    </p>
  </div>
</template>

<style scoped>
.corr td {
  text-align: center;
  border-bottom: 2px solid var(--surface);
  border-left: 2px solid var(--surface);
  border-radius: 4px;
}
.corr td:first-child {
  text-align: left;
}
.corr th {
  text-align: center;
}
</style>

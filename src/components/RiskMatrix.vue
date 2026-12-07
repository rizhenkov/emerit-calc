<script setup>
import { computed } from 'vue'
import { RISKS, PROTECT_LABEL, EPISODES, US_SHARE_OF_WORLD } from '../data/content.js'
import { ASSETS } from '../model/portfolio.js'
import { pct } from '../format.js'

const props = defineProps({ sim: Object })
// Доля американских акций в портфеле на последний месяц: весь S&P 500 + ~70% MSCI World
const usShare = computed(() => {
  if (!props.sim) return null
  const L = props.sim.total.length - 1
  const v = props.sim.values
  return (v.sp500[L] + US_SHARE_OF_WORLD * v.world[L]) / props.sim.total[L]
})
const targetUsShare = computed(() => (props.sim ? props.sim.weights.sp500 + props.sim.weights.world * US_SHARE_OF_WORLD : 0))

const icon = { yes: '✓', partial: '◐', no: '✕' }
const epTitle = (id) => EPISODES.find((e) => e.id === id)?.title
</script>

<template>
  <div class="card">
    <div class="chart-title">
      <h3>Какой актив от чего защищает</h3>
      <div class="legend">
        <span v-for="(l, k) in PROTECT_LABEL" :key="k"><span :class="['badge', k]">{{ icon[k] }}</span> {{ l }}</span>
      </div>
    </div>
    <div class="table-scroll">
      <table class="matrix">
        <thead>
          <tr>
            <th>Риск</th>
            <th v-for="a in ASSETS" :key="a.key"><i class="swatch" :style="{ background: a.color }" />{{ a.name }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in RISKS" :key="r.id">
            <td>
              <a :href="'#risk-' + r.id">{{ r.title }}</a>
            </td>
            <td v-for="a in ASSETS" :key="a.key">
              <!-- Есть пояснение — значок ведёт к строке актива в карточке риска -->
              <a v-if="r.why?.[a.key]" :href="`#risk-${r.id}-${a.key}`" class="cell-link" :title="`${PROTECT_LABEL[r[a.key]]}: ${r.why[a.key]}`">
                <span :class="['badge', r[a.key]]">{{ icon[r[a.key]] }}</span>
                <span class="sr">{{ a.name }}: {{ PROTECT_LABEL[r[a.key]] }}. Почему — в карточке риска</span>
              </a>
              <template v-else>
                <span :class="['badge', r[a.key]]" :title="PROTECT_LABEL[r[a.key]]">{{ icon[r[a.key]] }}</span>
                <span class="sr">{{ PROTECT_LABEL[r[a.key]] }}</span>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <div class="risks">
    <article v-for="r in RISKS" :id="'risk-' + r.id" :key="r.id" class="card">
      <h3>{{ r.title }}</h3>
      <p class="small" style="margin-top: 6px">{{ r.text }}</p>
      <p v-if="r.id === 'usdShock' && usShare !== null" class="small" style="margin-top: 6px">
        <b>Сейчас в американских акциях {{ pct(usShare) }} портфеля</b> (по цели — {{ pct(targetUsShare) }}). Падение
        доллара на 15% к злотому само по себе — это около {{ pct(-usShare * 0.15) }} портфеля.
      </p>
      <ul v-if="r.why" class="why">
        <li v-for="a in ASSETS" :id="`risk-${r.id}-${a.key}`" :key="a.key">
          <span :class="['badge', r[a.key]]" :title="PROTECT_LABEL[r[a.key]]">{{ icon[r[a.key]] }}</span>
          <span class="small"><b>{{ a.name }}</b> — {{ r.why[a.key] }}</span>
        </li>
      </ul>
      <div v-else class="chips">
        <span v-for="a in ASSETS" :key="a.key" class="chip small">
          <span :class="['badge', r[a.key]]">{{ icon[r[a.key]] }}</span>{{ a.name }}
        </span>
      </div>
      <p v-if="r.example.length" class="small muted" style="margin-top: 8px">
        Пример:
        <template v-for="(id, i) in r.example" :key="id">
          <a :href="'#ep-' + id">{{ epTitle(id) }}</a><span v-if="i < r.example.length - 1">, </span>
        </template>
      </p>
    </article>
  </div>
</template>

<style scoped>
.matrix td,
.matrix th {
  text-align: center;
  position: relative;
}
.matrix td:first-child,
.matrix th:first-child {
  text-align: left;
}
.matrix a {
  color: var(--text);
  text-decoration: none;
  border-bottom: 1px dotted var(--axis);
}
.badge {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
}
.badge.yes {
  background: color-mix(in oklab, var(--good) 20%, transparent);
  color: var(--good-text);
}
.badge.partial {
  background: color-mix(in oklab, var(--warn) 28%, transparent);
  color: var(--text);
}
.badge.no {
  background: color-mix(in oklab, var(--bad) 18%, transparent);
  color: var(--bad-text);
}
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
.risks {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  gap: 16px;
  margin-top: 16px;
}
.cell-link {
  display: inline-block;
  border-radius: 7px;
}
.matrix a.cell-link {
  border-bottom: 0;
}
.cell-link:hover .badge,
.cell-link:focus-visible .badge {
  outline: 2px solid var(--series-1);
  outline-offset: 1px;
}
.why {
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.why li {
  display: grid;
  grid-template-columns: 22px 1fr;
  gap: 8px;
  align-items: start;
  padding: 4px 6px;
  margin: 0 -6px;
  border-radius: 8px;
  scroll-margin-top: 160px;
}
.why li:target {
  background: color-mix(in oklab, var(--series-1) 16%, transparent);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px 2px 2px;
  border: 1px solid var(--border);
  border-radius: 8px;
}
</style>

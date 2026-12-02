<script setup>
import { computed } from 'vue'
import { EPISODES } from '../data/content.js'
import { ASSETS, PRICES_PLN, PRICES_LOCAL, LOCAL_CURRENCY, idxOf, periodReturn } from '../model/portfolio.js'
import { MARKET } from '../data/market.js'
import { pct, monthLabel } from '../format.js'

const props = defineProps({ sim: Object })

const cards = computed(() =>
  EPISODES.flatMap((e) => {
    const sa = props.sim.months.indexOf(e.from)
    const sb = props.sim.months.indexOf(e.to)
    if (sa < 0 || sb < 0) return []
    const a = idxOf(e.from)
    const b = idxOf(e.to)
    const rows = [
      ...ASSETS.map((x) => ({
        key: x.key,
        name: x.name,
        color: x.color,
        r: x.key === 'edo' ? periodReturn(props.sim.sleeveTwr.edo, sa, sb) : periodReturn(PRICES_PLN[x.key], a, b),
        local: x.key === 'edo' || LOCAL_CURRENCY[x.key] === 'PLN' ? null : periodReturn(PRICES_LOCAL[x.key], a, b),
        cur: LOCAL_CURRENCY[x.key],
        outside: x.key !== 'edo' && !(props.sim.weights[x.key] > 0),
      })),
      { key: 'portfolio', name: 'Портфель', color: 'var(--series-ink)', r: periodReturn(props.sim.twr, sa, sb), bold: true },
    ]
    const max = Math.max(0.1, ...rows.map((r) => Math.abs(r.r)))
    return [{ ...e, rows, max, usd: periodReturn(MARKET.usdPln, a, b) }]
  }),
)
</script>

<template>
  <div class="episodes">
    <article v-for="c in cards" :key="c.id" :id="'ep-' + c.id" class="card ep">
      <div class="ep-head">
        <h3>{{ c.title }}</h3>
        <span class="small muted">{{ monthLabel(c.from) }} → {{ monthLabel(c.to) }}</span>
      </div>
      <p class="small">{{ c.story }}</p>
      <div class="bars" role="table" :aria-label="'Изменение активов в PLN: ' + c.title">
        <div v-for="r in c.rows" :key="r.key" class="bar-row" role="row" :class="{ bold: r.bold }">
          <span class="lbl" role="cell"><i class="swatch" :style="{ background: r.color }" />{{ r.name }}<span v-if="r.outside" class="muted"> · вне портфеля</span></span>
          <span class="track" role="cell">
            <span class="zero" />
            <span
              class="fill"
              :style="{
                background: r.color,
                width: (Math.abs(r.r) / c.max) * 50 + '%',
                left: r.r >= 0 ? '50%' : 50 - (Math.abs(r.r) / c.max) * 50 + '%',
              }"
            />
          </span>
          <span class="val num" role="cell" :class="r.r < 0 ? 'neg' : 'pos'">{{ pct(r.r, true) }}</span>
          <span class="loc num small muted" role="cell">
            <template v-if="r.local !== null && r.local !== undefined">{{ pct(r.local, true) }} в {{ r.cur }}</template>
          </span>
        </div>
      </div>
      <p class="small muted fx">USD/PLN: {{ pct(c.usd, true) }} {{ c.usd > 0 ? '(злотый ослаб)' : '(злотый укрепился)' }}</p>
      <p class="lesson small"><b>Вывод:</b> {{ c.lesson }}</p>
    </article>
  </div>
</template>

<style scoped>
.episodes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr));
  gap: 16px;
}
.ep {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ep-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}
.bar-row {
  display: grid;
  grid-template-columns: 96px 1fr 58px 92px;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.bar-row.bold {
  font-weight: 600;
  border-top: 1px solid var(--grid);
  padding-top: 6px;
}
.lbl {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.track {
  position: relative;
  height: 12px;
}
.zero {
  position: absolute;
  left: 50%;
  top: -3px;
  bottom: -3px;
  border-left: 1px solid var(--axis);
}
.fill {
  position: absolute;
  top: 0;
  height: 12px;
  border-radius: 4px;
}
.val {
  text-align: right;
}
.loc {
  text-align: right;
  white-space: nowrap;
}
.lesson {
  background: var(--surface-2);
  border-radius: 10px;
  padding: 10px 12px;
  margin-top: auto;
}
.fx {
  margin-top: -4px;
}
@media (max-width: 420px) {
  .bar-row {
    grid-template-columns: 100px 1fr 56px;
  }
  .loc {
    display: none;
  }
}
</style>

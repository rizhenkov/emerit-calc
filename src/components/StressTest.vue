<script setup>
import { computed } from 'vue'
import { ASSETS, YEARLY_AMOUNT, DEFAULT_WEIGHTS, simulate, weightsLabel, contribOf } from '../model/portfolio.js'
import { SHOCKS, LOST_DECADE, assetShock, applyShock, lostDecade } from '../model/stress.js'
import { pln, signedPln, pct } from '../format.js'
import { presetByKey } from '../data/presets.js'

const props = defineProps({ sim: Object })

// Для сравнения: исходные доли и пример «упора на S&P и золото» с границы оптимизатора
const HEAVY = presetByKey.heavy.weights
const same = (a, b) => ASSETS.every((x) => Math.abs((a[x.key] || 0) - (b[x.key] || 0)) < 1e-9)

const portfolios = computed(() => {
  const list = [{ key: 'yours', label: 'Ваш ' + weightsLabel(props.sim.weights), sim: props.sim, yours: true }]
  if (!same(props.sim.weights, DEFAULT_WEIGHTS))
    list.push({
      key: 'default',
      label: 'Классический ' + weightsLabel(DEFAULT_WEIGHTS),
      sim: simulate(DEFAULT_WEIGHTS, props.sim.mode, contribOf(props.sim)),
    })
  if (!same(props.sim.weights, HEAVY))
    list.push({
      key: 'heavy',
      label: 'США + золото ' + weightsLabel(HEAVY),
      sim: simulate(HEAVY, props.sim.mode, contribOf(props.sim)),
    })
  return list
})

const cards = computed(() =>
  SHOCKS.map((s) => {
    const assets = ASSETS.map((a) => ({ ...a, r: assetShock(s, a.key) })).filter((a) => Math.abs(a.r) > 1e-9)
    const rows = portfolios.value.map((p) => ({ ...p, ...applyShock(p.sim, s) }))
    const max = Math.max(0.2, ...rows.map((r) => Math.abs(r.change)))
    return { ...s, assets, rows, max }
  }),
)

const decade = computed(() => portfolios.value.map((p) => ({ ...p, ...lostDecade(p.sim) })))
// Потеря в годах взносов (если взносов нет — не показываем)
const yearly = computed(() => props.sim.yearlyAmount ?? YEARLY_AMOUNT)
const years = (loss) => (yearly.value > 0 ? Math.abs(loss) / yearly.value : null)
</script>

<template>
  <div class="stress">
    <article v-for="c in cards" :key="c.key" class="card st">
      <h3>{{ c.title }}</h3>
      <p class="small">{{ c.story }}</p>
      <p class="small chips">
        <span v-for="a in c.assets" :key="a.key">
          <i class="swatch" :style="{ background: a.color }" />{{ a.name }}
          <b :class="a.r < 0 ? 'neg' : 'pos'">{{ pct(a.r, true) }}</b>
        </span>
        <span class="muted">— в злотых</span>
      </p>
      <div class="bars" role="table" :aria-label="'Изменение портфелей: ' + c.title">
        <div v-for="r in c.rows" :key="r.key" class="bar-row" role="row" :class="{ bold: r.yours }">
          <span class="lbl" role="cell" :title="r.label">{{ r.label }}</span>
          <span class="track" role="cell">
            <span class="zero" />
            <span
              class="fill"
              :style="{
                background: r.yours ? 'var(--series-ink)' : 'var(--neutral-line)',
                width: (Math.abs(r.change) / c.max) * 50 + '%',
                left: r.change >= 0 ? '50%' : 50 - (Math.abs(r.change) / c.max) * 50 + '%',
              }"
            />
          </span>
          <span class="val num" role="cell" :class="r.change < 0 ? 'neg' : 'pos'">{{ pct(r.change, true) }}</span>
          <span class="zl num small muted" role="cell">
            {{ signedPln(r.loss) }}<template v-if="r.loss < 0 && years(r.loss) !== null"> · {{ years(r.loss).toFixed(1).replace('.', ',') }} г. взносов</template>
          </span>
        </div>
      </div>
    </article>

    <article class="card st wide">
      <h3>Потерянное десятилетие</h3>
      <p class="small">
        Следующие {{ LOST_DECADE.years }} лет акции и золото в злотых стоят на месте (американские акции в 2000–2012 и золото после
        1980 года так и жили). Взносы по {{ pln(yearly) }} в год (ещё {{ pln(yearly * LOST_DECADE.years) }}) продолжаются по целевым долям, EDO приносит
        инфляцию {{ pct(LOST_DECADE.inflation) }} + маржу {{ pct(LOST_DECADE.edoMargin) }}. Падения нет, есть тихая потеря
        покупательной силы.
      </p>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Портфель</th>
              <th>Сейчас</th>
              <th>Через {{ LOST_DECADE.years }} лет</th>
              <th>В сегодняшних злотых</th>
              <th>Покупательная сила к вложенному</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="d in decade" :key="d.key" :style="d.yours ? 'font-weight:600' : ''">
              <td>{{ d.label }}</td>
              <td>{{ pln(d.start) }}</td>
              <td>{{ pln(d.final) }}</td>
              <td>{{ pln(d.real) }}</td>
              <td :class="d.realChange < 0 ? 'neg' : 'pos'">{{ pct(d.realChange, true) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="small muted">
        Последняя колонка: сколько стоят деньги через {{ LOST_DECADE.years }} лет в ценах сегодняшнего дня по сравнению с
        суммой «текущий портфель + будущие взносы». Чем больше EDO, тем меньше потеря: только эта часть растёт вместе с
        инфляцией.
      </p>
    </article>
  </div>
  <p class="small muted note">
    Шоки применяются мгновенно к нынешнему составу каждого портфеля (с учётом того, как доли разошлись в выбранном
    режиме ребалансировки). Валюта считается по самим компаниям: MSCI World — на 70% доллар, на 30% евро. Это
    гипотетические сценарии, а не прогноз; цифры шоков взяты из похожих эпизодов прошлого.
  </p>
</template>

<style scoped>
.stress {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr));
  gap: 16px;
}
.st {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.wide {
  grid-column: 1 / -1;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
}
.chips b {
  font-weight: 600;
  margin-left: 4px;
}
.bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: auto;
}
.bar-row {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: baseline;
  gap: 2px 10px;
  font-size: 13px;
}
.bar-row.bold {
  font-weight: 600;
}
.lbl {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.track {
  grid-column: 1 / -1;
  grid-row: 2;
  position: relative;
  height: 10px;
  margin-bottom: 4px;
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
  height: 10px;
  border-radius: 4px;
}
.val,
.zl {
  text-align: right;
  white-space: nowrap;
}
.note {
  margin-top: 12px;
  max-width: 760px;
}
@media (max-width: 420px) {
  .zl {
    grid-column: 1 / -1;
    grid-row: 3;
    text-align: left;
  }
}
</style>

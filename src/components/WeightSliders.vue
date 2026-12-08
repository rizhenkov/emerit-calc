<script setup>
import { computed, ref, watch } from 'vue'
import { ASSETS, simulate, maxDrawdown, weightsLabel } from '../model/portfolio.js'
import { PRESETS } from '../data/presets.js'
import { kpln, pct } from '../format.js'
import { customWeights } from '../state/plan.js'

// Доли в процентах (целые). Каждый ползунок двигается сам по себе: остальные не подстраиваются.
// Пока сумма не равна 100%, страница показывает последний набор долей, где сумма была ровно 100%.
const weights = defineModel({ type: Object, required: true })
const props = defineProps({ mode: { type: String, default: 'none' }, years: { type: Number, default: 15 }, start: Number, yearly: Number })
const KEYS = ASSETS.map((a) => a.key)
const toPct = (w) => Object.fromEntries(KEYS.map((k) => [k, Math.round((w[k] || 0) * 100)]))

const draft = ref(toPct(weights.value))
const sum = computed(() => KEYS.reduce((s, k) => s + draft.value[k], 0))
// Если доли сменились снаружи (загрузка, другой компонент) — показываем их
watch(weights, (w) => {
  const p = toPct(w)
  if (KEYS.some((k) => p[k] !== draft.value[k]) && sum.value === 100) draft.value = p
})

function setShare(key, raw) {
  draft.value = { ...draft.value, [key]: Math.min(100, Math.max(0, Math.round(Number(raw) || 0))) }
  if (sum.value === 100) weights.value = Object.fromEntries(KEYS.map((k) => [k, draft.value[k] / 100]))
}

// Пресеты: итог и просадка — в выбранном режиме ребалансировки
const presets = computed(() =>
  PRESETS.map((p) => {
    const s = simulate(p.weights, props.mode, { startYears: props.years, start: props.start, yearly: props.yearly })
    const pc = toPct(p.weights)
    return {
      ...p,
      final: s.total[s.total.length - 1],
      mdd: maxDrawdown(s.twr).value,
      active: KEYS.every((k) => pc[k] === draft.value[k]),
    }
  }),
)
function applyPreset(p) {
  if (!p.weights) return
  draft.value = toPct(p.weights)
  weights.value = { ...p.weights }
}

// «Свой»: доли, не совпадающие ни с одним пресетом, запоминаются — к ним можно вернуться кликом
const samePct = (a, b) => {
  const pa = toPct(a)
  const pb = toPct(b)
  return KEYS.every((k) => pa[k] === pb[k])
}
watch(
  weights,
  (w) => {
    if (!PRESETS.some((p) => samePct(p.weights, w))) customWeights.value = { ...w }
  },
  { immediate: true },
)
const custom = computed(() => {
  const w = customWeights.value
  const base = { key: 'custom', name: 'Свой', custom: true }
  if (!w) return { ...base, weights: null, active: false, note: '' }
  const s = simulate(w, props.mode, { startYears: props.years, start: props.start, yearly: props.yearly })
  const pc = toPct(w)
  return {
    ...base,
    weights: w,
    final: s.total[s.total.length - 1],
    mdd: maxDrawdown(s.twr).value,
    active: sum.value === 100 && KEYS.every((k) => pc[k] === draft.value[k]),
    note: 'Ваш набор долей. Он запоминается, пока вы пробуете готовые, — кликните сюда, чтобы вернуться к нему.',
  }
})
const cards = computed(() => [...presets.value, custom.value])
</script>

<template>
  <div class="presets" role="group" aria-label="Готовые наборы долей">
    <button
      v-for="p in cards"
      :key="p.key"
      type="button"
      class="preset"
      :class="{ active: p.active, custom: p.custom, empty: p.custom && !p.weights }"
      :aria-pressed="p.active"
      :disabled="!p.weights"
      :title="p.note"
      @click="applyPreset(p)"
    >
      <b>{{ p.name }}</b>
      <template v-if="!p.weights">
        <span class="mini-alloc empty-bar" aria-hidden="true" />
        <span class="small muted">подвиньте ползунки — набор запомнится здесь</span>
      </template>
      <template v-else>
      <!-- Доли полоской — те же цвета, что у ползунков ниже -->
      <span class="mini-alloc" aria-hidden="true">
        <i v-for="a in ASSETS.filter((x) => p.weights[x.key] > 0)" :key="a.key" :style="{ flex: p.weights[a.key], background: a.color }" />
      </span>
      <span class="small muted">{{ weightsLabel(p.weights) }}</span>
      <span class="small num">{{ kpln(p.final) }} zł · <span :class="p.mdd < -0.001 ? 'neg' : ''">{{ p.mdd < -0.001 ? pct(p.mdd) : 'без просадок' }}</span></span>
      </template>
    </button>
  </div>
  <p class="small muted preset-note">
    {{ cards.find((p) => p.active)?.note || 'Свои доли. Пресеты выше — готовые наборы; итог и просадка у них посчитаны в выбранном режиме ребалансировки.' }}
  </p>
  <div class="sliders">
    <div v-for="a in ASSETS" :key="a.key" class="row">
      <label :for="'w-' + a.key" class="name"><i class="swatch" :style="{ background: a.color }" />{{ a.name }}</label>
      <input
        :id="'w-' + a.key"
        type="range"
        min="0"
        max="100"
        step="1"
        :value="draft[a.key]"
        :style="{ '--fill': draft[a.key] + '%', '--c': a.color }"
        @input="setShare(a.key, $event.target.value)"
      />
      <span class="num-box">
        <input
          type="number"
          min="0"
          max="100"
          step="1"
          inputmode="numeric"
          :value="draft[a.key]"
          :aria-label="`Доля ${a.name}, %`"
          @change="setShare(a.key, $event.target.value)"
        />%
      </span>
    </div>
    <div class="foot small">
      <span v-if="sum === 100" class="muted">Сумма 100% ✓</span>
      <span v-else class="warn" role="status">
        <b>⚠ Сумма {{ sum }}%</b> — {{ sum > 100 ? `уберите ${sum - 100}%` : `добавьте ${100 - sum}%` }}.
        Пока сумма не 100%, страница считает прошлые доли {{ weightsLabel(weights) }}.
      </span>
    </div>
  </div>
</template>
<style scoped>
.sliders {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 14px;
}
.row {
  display: grid;
  grid-template-columns: 120px 1fr 72px;
  align-items: center;
  gap: 12px;
}
.name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
}
input[type='range'] {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 6px;
  border-radius: 3px;
  background: linear-gradient(to right, var(--c) var(--fill), var(--surface-2) var(--fill));
  outline: none;
  cursor: pointer;
}
input[type='range']::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--surface);
  border: 2px solid var(--c);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
}
input[type='range']::-moz-range-thumb {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--surface);
  border: 2px solid var(--c);
}
input[type='range']:focus-visible {
  outline: 2px solid var(--c);
  outline-offset: 4px;
}
.num-box {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  justify-self: end;
  font-size: 14px;
  color: var(--text-2);
}
.num-box input {
  width: 52px;
  font: inherit;
  font-variant-numeric: tabular-nums;
  text-align: right;
  padding: 3px 6px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
}
.foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 2px;
}
.warn {
  color: var(--bad-text);
}
.presets {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 160px), 1fr));
  gap: 8px;
  margin-top: 16px;
}
.preset {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  text-align: left;
  font: inherit;
  font-size: 14px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  cursor: pointer;
}
.mini-alloc {
  display: flex;
  gap: 2px;
  width: 100%;
  height: 6px;
  margin: 5px 0 3px;
  border-radius: 3px;
  overflow: hidden;
}
.mini-alloc i {
  min-width: 2px;
}
.preset.custom {
  border-style: dashed;
}
.preset.custom.active {
  border-style: solid;
}
.preset:disabled {
  cursor: default;
  opacity: 0.75;
}
.empty-bar {
  background: repeating-linear-gradient(90deg, var(--border) 0 6px, transparent 6px 10px);
}
.preset:hover {
  border-color: var(--axis);
}
.preset.active {
  background: var(--surface);
  border-color: var(--series-1);
  box-shadow: inset 0 0 0 1px var(--series-1);
}
.preset:focus-visible {
  outline: 2px solid var(--series-1);
  outline-offset: 2px;
}
.preset-note {
  margin-top: 8px;
  min-height: 1.5em;
}
@media (max-width: 520px) {
  .row {
    grid-template-columns: 1fr 72px;
  }
  .row input[type='range'] {
    grid-column: 1 / -1;
    grid-row: 2;
  }
}
</style>

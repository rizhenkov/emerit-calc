<script setup>
import { computed } from 'vue'
import { ASSETS, DEFAULT_WEIGHTS, weightsLabel } from '../model/portfolio.js'

// Доли в процентах (целые). Сумма всегда 100: при изменении одной доли остальные
// меняются пропорционально своим текущим размерам.
const weights = defineModel({ type: Object, required: true })
const KEYS = ASSETS.map((a) => a.key)

const pctOf = computed(() => Object.fromEntries(KEYS.map((k) => [k, Math.round((weights.value[k] || 0) * 100)])))
const isDefault = computed(() => KEYS.every((k) => pctOf.value[k] === Math.round(DEFAULT_WEIGHTS[k] * 100)))

function setShare(key, raw) {
  const v = Math.min(100, Math.max(0, Math.round(Number(raw) || 0)))
  const cur = pctOf.value
  const others = KEYS.filter((k) => k !== key)
  const rest = 100 - v
  const othersSum = others.reduce((s, k) => s + cur[k], 0)
  const next = { [key]: v }
  // Остаток делим пропорционально; если остальные все нули — поровну
  const raws = others.map((k) => (othersSum > 0 ? (cur[k] / othersSum) * rest : rest / others.length))
  const floors = raws.map(Math.floor)
  let left = rest - floors.reduce((a, b) => a + b, 0)
  // Недостающие проценты — тем, у кого больше дробная часть
  const order = raws.map((r, i) => [r - floors[i], i]).sort((a, b) => b[0] - a[0])
  for (const [, i] of order) {
    if (left <= 0) break
    floors[i] += 1
    left -= 1
  }
  others.forEach((k, i) => (next[k] = floors[i]))
  weights.value = Object.fromEntries(KEYS.map((k) => [k, next[k] / 100]))
}

const reset = () => (weights.value = { ...DEFAULT_WEIGHTS })
</script>

<template>
  <div class="sliders">
    <div v-for="a in ASSETS" :key="a.key" class="row">
      <label :for="'w-' + a.key" class="name"><i class="swatch" :style="{ background: a.color }" />{{ a.name }}</label>
      <input
        :id="'w-' + a.key"
        type="range"
        min="0"
        max="100"
        step="1"
        :value="pctOf[a.key]"
        :style="{ '--fill': pctOf[a.key] + '%', '--c': a.color }"
        @input="setShare(a.key, $event.target.value)"
      />
      <span class="num-box">
        <input
          type="number"
          min="0"
          max="100"
          step="1"
          inputmode="numeric"
          :value="pctOf[a.key]"
          :aria-label="`Доля ${a.name}, %`"
          @change="setShare(a.key, $event.target.value)"
        />%
      </span>
    </div>
    <div class="foot small muted">
      <span>Сумма всегда 100%: остальные доли подстраиваются пропорционально.</span>
      <button type="button" class="reset" :disabled="isDefault" @click="reset">
        Вернуть {{ weightsLabel(DEFAULT_WEIGHTS) }}
      </button>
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
.reset {
  font: inherit;
  padding: 4px 10px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  cursor: pointer;
}
.reset:disabled {
  opacity: 0.5;
  cursor: default;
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

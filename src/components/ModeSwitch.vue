<script setup>
import { MODES } from '../model/portfolio.js'

const model = defineModel({ type: String, required: true })
</script>

<template>
  <div class="mode-bar">
    <div class="mode-inner">
      <span class="mode-label small muted" id="mode-label">Ребалансировка</span>
      <div class="seg" role="radiogroup" aria-labelledby="mode-label">
        <button
          v-for="m in MODES"
          :key="m.key"
          type="button"
          role="radio"
          :aria-checked="model === m.key"
          :class="{ active: model === m.key }"
          @click="model = m.key"
        >
          <b>{{ m.label }}</b>
          <span class="small">{{ m.short }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mode-bar {
  position: sticky;
  top: 0;
  z-index: 20;
  background: color-mix(in oklab, var(--page) 88%, transparent);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--border);
}
.mode-inner {
  max-width: 1180px;
  margin: 0 auto;
  padding: 8px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
}
.seg {
  display: flex;
  gap: 4px;
  padding: 4px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 12px;
  flex: 1;
  max-width: 720px;
}
button {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  padding: 6px 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  text-align: left;
  cursor: pointer;
  min-width: 0;
}
button b {
  font-size: 14px;
  color: var(--text);
  font-weight: 600;
}
button span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
button:hover {
  background: color-mix(in oklab, var(--surface) 60%, transparent);
}
button.active {
  background: var(--surface);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  color: var(--text-2);
}
button:focus-visible {
  outline: 2px solid var(--series-1);
  outline-offset: 1px;
}
@media (max-width: 640px) {
  .mode-label {
    display: none;
  }
  button span {
    display: none;
  }
  button {
    align-items: center;
  }
}
</style>

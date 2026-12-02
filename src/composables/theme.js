import { reactive, onMounted, onBeforeUnmount } from 'vue'

// ECharts не понимает CSS var(), поэтому читаем токены и пересчитываем при смене темы.
const NAMES = [
  'surface', 'text', 'text-2', 'grid', 'axis',
  'series-1', 'series-2', 'series-3', 'series-4', 'series-5', 'series-6', 'series-ink', 'neutral-line',
  'div-pos', 'div-neg', 'div-mid', 'good', 'bad',
]

const tokens = reactive({ version: 0 })

function read() {
  const cs = getComputedStyle(document.documentElement)
  for (const n of NAMES) tokens[n] = cs.getPropertyValue('--' + n).trim()
  tokens.version++
}

let listeners = 0
let mq
const onChange = () => read()

export function useTheme() {
  if (!tokens.surface) read()
  onMounted(() => {
    if (listeners++ === 0) {
      mq = window.matchMedia('(prefers-color-scheme: dark)')
      mq.addEventListener('change', onChange)
    }
  })
  onBeforeUnmount(() => {
    if (--listeners === 0) mq?.removeEventListener('change', onChange)
  })
  return tokens
}

// Цвет актива по ключу
export const assetToken = {
  edo: 'series-1',
  world: 'series-2',
  sp500: 'series-3',
  gold: 'series-4',
  europe: 'series-5',
  poland: 'series-6',
  portfolio: 'series-ink',
}

// Базовые настройки осей и подсказки
export function baseChart(t) {
  return {
    backgroundColor: 'transparent',
    textStyle: { fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif', color: t['text-2'] },
    grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      backgroundColor: t.surface,
      borderColor: t.grid,
      textStyle: { color: t.text, fontSize: 12 },
      axisPointer: { type: 'line', lineStyle: { color: t.axis } },
      confine: true,
    },
  }
}

export function timeAxis(t, months) {
  return {
    type: 'category',
    data: months,
    boundaryGap: false,
    axisLine: { lineStyle: { color: t.axis } },
    axisTick: { show: false },
    axisLabel: {
      color: t['text-2'],
      interval: (i, v) => v.endsWith('-12') && Number(v.slice(0, 4)) % 2 === 1,
      formatter: (v) => String(Number(v.slice(0, 4)) + 1),
      hideOverlap: true,
    },
  }
}

export function valueAxis(t, formatter) {
  return {
    type: 'value',
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { lineStyle: { color: t.grid } },
    axisLabel: { color: t['text-2'], formatter },
  }
}

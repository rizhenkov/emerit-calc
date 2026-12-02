<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import * as echarts from 'echarts/core'
import { LineChart, BarChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, MarkLineComponent } from 'echarts/components'
import { LabelLayout } from 'echarts/features'
import { SVGRenderer } from 'echarts/renderers'

echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, MarkLineComponent, LabelLayout, SVGRenderer])

const props = defineProps({
  option: { type: Object, required: true },
  height: { type: Number, default: 360 },
  label: { type: String, default: '' },
})

const el = ref(null)
let chart
let ro

onMounted(() => {
  chart = echarts.init(el.value, null, { renderer: 'svg' })
  chart.setOption(props.option)
  ro = new ResizeObserver(() => chart?.resize())
  ro.observe(el.value)
})
watch(
  () => props.option,
  (o) => chart?.setOption(o, { notMerge: true }),
)
onBeforeUnmount(() => {
  ro?.disconnect()
  chart?.dispose()
})
</script>

<template>
  <div ref="el" role="img" :aria-label="label" :style="{ height: height + 'px', width: '100%' }" />
</template>

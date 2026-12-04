<template>
    <figure class="chart" aria-label="每页七天的住院体温单">
        <div ref="frame" class="chart-frame" @mouseleave="activeTip = null">
            <div ref="surface" class="chart-surface" role="img" aria-label="体温、脉搏、心率、疼痛评分、呼吸、事件及每日护理记录"></div>
            <div v-if="activeTip" class="chart-tip" :style="tipStyle" role="tooltip">{{ activeTip.content }}</div>
        </div>
        <figcaption class="legend">
            <span class="blue">× 腋温　● 口温　○ 肛温　◆ 部位未注明</span>
            <span class="red">● 脉搏　○ 心率 / 降温复测</span>
            <span>● 疼痛　↑ ↓ 超出刻度</span>
        </figcaption>
    </figure>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Group, type ZRenderType } from 'zrender';
import type { ChartDay } from './chart-model';
import { chartLayout, drawBase } from './draw-base';
import { drawData, type ChartTip } from './draw-data';
import { initCvs } from './draw-tools';

const props = defineProps<{ days: ChartDay[] }>();
const frame = ref<HTMLElement | null>(null);
const surface = ref<HTMLElement | null>(null);
const activeTip = ref<ChartTip | null>(null);
let chart: ZRenderType | undefined;
let drawnPage: Group | undefined;
let observer: ResizeObserver | undefined;
let lastWidth = 0;

const tipStyle = computed(() => {
    if (!activeTip.value) {
        return {};
    }
    return {
        left: `${Math.max(4, Math.min(activeTip.value.x + 10, lastWidth - 228))}px`,
        top: `${Math.max(4, activeTip.value.y - 66)}px`,
    };
});

/** @description 根据当前容器尺寸重绘同一实例 */
function renderChart() {
    if (!frame.value || !surface.value) {
        return;
    }
    const width = frame.value.clientWidth;
    const layout = chartLayout(width);
    activeTip.value = null;
    if (!chart) {
        chart = initCvs(surface.value, width, layout.height);
    } else if (width !== lastWidth) {
        chart.resize({ width, height: layout.height });
    }
    lastWidth = width;
    // 替换绘图组。SVG 渲染器的 clear 会清空下一次更新依赖的节点。
    const nextPage = new Group();
    drawBase(nextPage, layout);
    drawData(nextPage, layout, props.days, tip => { activeTip.value = tip; });
    if (drawnPage) {
        chart.remove(drawnPage);
    }
    chart.add(nextPage);
    drawnPage = nextPage;
}

onMounted(() => {
    renderChart();
    observer = new ResizeObserver(() => {
        if (frame.value && frame.value.clientWidth !== lastWidth) {
            renderChart();
        }
    });
    if (frame.value) {
        observer.observe(frame.value);
    }
});
watch(() => props.days, renderChart, { flush: 'post' });
onBeforeUnmount(() => {
    observer?.disconnect();
    chart?.dispose();
});
</script>

<style scoped>
.chart { margin: 0; overflow-x: auto; }
.chart-frame { position: relative; min-width: 850px; }
.chart-surface { width: 100%; }
.chart-tip {
    position: absolute;
    z-index: 2;
    max-width: 220px;
    padding: 7px 10px;
    border-radius: 5px;
    color: #fff;
    background: #223246;
    font-size: 12px;
    line-height: 1.45;
    white-space: pre-line;
    pointer-events: none;
}
.legend { display: flex; flex-wrap: wrap; gap: .45rem 1.2rem; margin-top: 1rem; font-size: .81rem; }
.blue { color: #1456b8; }
.red { color: #b52638; }
</style>

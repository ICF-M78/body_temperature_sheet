<template>
    <figure class="chart" aria-label="每页七天的住院体温单">
        <div ref="frame" class="chart-frame" @mouseleave="activeTip = null">
            <div
                ref="surface"
                class="chart-surface"
                role="img"
                aria-label="体温、脉搏、心率、疼痛评分、呼吸、事件及每日护理记录"
            ></div>
            <div v-if="activeTip" class="chart-tip" :style="tipStyle" role="tooltip">
                {{ activeTip.content }}
            </div>
        </div>
        <figcaption class="legend">
            <h3>说明</h3>
            <ul>
                <li><span class="red" aria-hidden="true">●</span>脉搏</li>
                <li><span class="blue" aria-hidden="true">×</span>腋温</li>
                <li><span class="blue" aria-hidden="true">●</span>口温</li>
                <li><span class="blue" aria-hidden="true">○</span>肛温</li>
                <li><span class="blue" aria-hidden="true">◆</span>部位未注明</li>
                <li><span class="red" aria-hidden="true">○</span>心率 / 降温复测</li>
                <li><span aria-hidden="true">●</span>疼痛</li>
                <li><span aria-hidden="true">↑↓</span>超出刻度</li>
            </ul>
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
    drawData(nextPage, layout, props.days, tip => {
        activeTip.value = tip;
    });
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
.chart {
    display: grid;
    grid-template-columns: minmax(850px, 1fr) max-content;
    gap: 16px;
    align-items: start;
    margin: 0;
    overflow-x: auto;
}
.chart-frame {
    position: relative;
    min-width: 850px;
}
.chart-surface {
    width: 100%;
}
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
.legend {
    padding: 12px 4px 0 0;
    font-size: 0.81rem;
    color: #202c38;
}
.legend h3 {
    margin: 0 0 0.5rem;
    font-size: 0.9rem;
}
.legend ul {
    display: flex;
    flex-direction: column;
    gap: 0.34rem 0.85rem;
    margin: 0;
    padding: 0;
    list-style: none;
}
.legend li {
    display: flex;
    align-items: baseline;
    white-space: nowrap;
}
.legend li span {
    width: 1.6em;
    font-weight: 700;
    text-align: center;
    margin-right: 0.25em;
}
.blue {
    color: #1456b8;
}
.red {
    color: #b52638;
}
@media (max-width: 1040px) {
    .chart {
        display: block;
    }
    .legend ul {
        flex-direction: row;
        flex-wrap: wrap;
    }
}
</style>

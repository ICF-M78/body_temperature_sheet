import type { Group } from 'zrender';
import { seriesSegments, type ChartDay } from '../chart-model';
import type { ChartLayout } from '../draw-base';
import { createDrawingContext, type ChartTip } from './drawing-context';
import { drawPulseDeficit } from './pulse-deficit';
import { drawVitalSigns } from './vital-signs';
import { drawAnnotations } from './annotations';
import { drawSlotMeasurements } from './slot-measurements';
import { drawDailyRecords } from './daily-records';

export type { ChartTip } from './drawing-context';

/**
 * @description 组织普通住院版当前页的数据绘制
 * @remarks 按原有顺序绘制短绌区域、体征、时段内容和日记录，各任务共用当前页上下文。
 * @param chart 当前绘图页的元素组
 * @param layout 图面尺寸
 * @param days 当前页的日期
 * @param hover 提示显示或隐藏的回调
 */
export function drawData(
    chart: Group,
    layout: ChartLayout,
    days: ChartDay[],
    hover: (tip: ChartTip | null) => void
) {
    const context = createDrawingContext(chart, layout, hover);
    const pulseSegments = seriesSegments(days, 'pulse');
    const heartSegments = seriesSegments(days, 'heartRate');
    drawPulseDeficit(context, pulseSegments, heartSegments);
    drawVitalSigns(context, days, pulseSegments, heartSegments);

    // 保持各时段内的添加顺序，避免同层级标记相互覆盖的行为发生变化。
    let respirationIndex = 0;
    for (const [index, slot] of days.flatMap(day => day.slots).entries()) {
        drawAnnotations(context, index, slot);
        if (slot.record) {
            respirationIndex = drawSlotMeasurements(context, index, slot.record, respirationIndex);
        }
    }
    drawDailyRecords(context, days);
}

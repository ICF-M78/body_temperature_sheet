import type { Element, Group } from 'zrender';
import type { SlotRecord } from '../../../../shared/temperature-sheet';
import { chartColors, chartGrid, type ChartLayout } from '../draw-base';
import { seriesBounds, type SeriesName } from '../chart-model';
import { text, type Point } from '../draw-tools';

export interface ChartTip extends Point {
    content: string;
}

/** @description 查找曲线坐标，体温和脉搏刻度共用同一绘图区 */
function ordinate(series: SeriesName, value: number) {
    const [min, max] = seriesBounds[series];
    const high = series === 'painScore' ? chartGrid.painTop : chartGrid.vitalTop;
    const low = series === 'painScore' ? chartGrid.vitalTop : chartGrid.vitalBottom;
    const position = (value - min) / (max - min);
    return low - position * (low - high);
}

/**
 * @description 创建一页绘图共用的坐标换算与文字提示工具
 * @remarks 每次重绘独立创建，所有绘制任务使用同一格宽和提示回调，不持有全局状态。
 * @param chart 当前页的绘图组
 * @param layout 图面尺寸
 * @param hover 显示或隐藏悬浮提示的回调
 * @returns 当前页的绘图上下文
 */
export function createDrawingContext(
    chart: Group,
    { unit }: ChartLayout,
    hover: (tip: ChartTip | null) => void
) {
    const gridX = (column: number) => 1 + column * unit;
    const gridY = (row: number) => 1 + row * unit;
    const center = (index: number) => gridX(chartGrid.labelWidth + index + 0.5);
    const pointOf = (index: number, series: SeriesName, value: number) => ({
        x: center(index),
        y: gridY(ordinate(series, value)),
    });
    const tip = (element: Element, content: string) => {
        element.on('mouseover', event => hover({ x: event.offsetX, y: event.offsetY, content }));
        element.on('mouseout', () => hover(null));
        return element;
    };
    const write = (
        x: number,
        row: number,
        label: string,
        fill = chartColors.ink,
        maxWidth?: number
    ) => {
        if (label) {
            const element = text({ x, y: gridY(row) }, label, {
                fill,
                fontSize: 12,
                align: 'center',
                verticalAlign: 'middle',
                width: maxWidth,
                overflow: maxWidth ? 'truncate' : undefined,
            });
            chart.add(maxWidth ? tip(element, label) : element);
        }
    };
    const details = (
        record: SlotRecord,
        name: string,
        value: string,
        measuredAt = record.measuredAt
    ) => {
        const timeLine = measuredAt ? `\n实测 ${measuredAt.replace('T', ' ')}` : '';
        const hour = String(record.hour).padStart(2, '0');
        return `${name} ${value}\n${record.date} · ${hour}:00${timeLine}`;
    };

    return { chart, unit, gridX, gridY, center, pointOf, tip, write, details };
}

export type DrawingContext = ReturnType<typeof createDrawingContext>;

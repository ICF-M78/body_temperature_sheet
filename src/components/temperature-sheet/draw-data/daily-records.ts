import type { ChartDay } from '../chart-model';
import { chartColors, chartGrid, summaryRows } from '../draw-base';
import type { DrawingContext } from './drawing-context';

/**
 * @description 绘制日期、住院及术后产后天数和底栏日记录
 * @remarks 超出住院范围的日期保持空白，底栏文字过长时截断并提供完整提示。
 * @param context 当前页绘图上下文
 * @param days 当前页日期与日记录
 */
export function drawDailyRecords(context: DrawingContext, days: ChartDay[]) {
    const { unit, gridX, write } = context;
    for (const [index, day] of days.entries()) {
        if (day.dayInHospital === null) {
            continue;
        }
        const x = gridX(chartGrid.labelWidth + index * 6 + 3);
        write(x, 0.5, index === 0 || day.date.endsWith('-01') ? day.date : day.date.slice(5));
        write(x, 1.5, String(day.dayInHospital));
        write(x, 2.5, day.afterOperation, chartColors.red);
        write(x, 3.5, day.afterDelivery);
        const summary = day.summary;
        if (summary) {
            for (const [row, { value }] of summaryRows.entries()) {
                const content = value(summary);
                const y = chartGrid.summaryTop + row + 0.5;
                if (Array.isArray(content)) {
                    write(x - unit * 1.5, y, content[0], chartColors.ink, unit * 3 - 6);
                    write(x + unit * 1.5, y, content[1], chartColors.ink, unit * 3 - 6);
                } else {
                    write(x, y, content, chartColors.ink, unit * 6 - 6);
                }
            }
        }
    }
}

import type { SlotRecord } from '../../../../shared/temperature-sheet';
import { isOnScale, seriesBounds } from '../chart-model';
import { chartColors, chartGrid } from '../draw-base';
import { circle, line, text } from '../draw-tools';
import type { DrawingContext } from './drawing-context';
import { seriesOrder, seriesColors, seriesNames } from './series-style';

/**
 * @description 绘制一个时段的呼吸、降温复测与越界提示
 * @remarks 呼吸上下交错只按实测条数推进；降温复测保留与原测量的同格关联。
 * @param context 当前页绘图上下文
 * @param index 时段在本页的位置，从 0 开始
 * @param record 当前时段测量
 * @param respirationIndex 本页此前已绘制的呼吸记录数
 * @returns 加上当前时段后的呼吸记录数
 */
export function drawSlotMeasurements(
    context: DrawingContext,
    index: number,
    record: SlotRecord,
    respirationIndex: number
): number {
    const { chart, center, gridY, pointOf, tip, write, details } = context;
    const x = center(index);
    if (
        record.respiration !== null &&
        record.interruption !== 'refused' &&
        record.interruption !== 'away'
    ) {
        // 每页第一条实测呼吸写在上方，缺格不改变交错顺序。
        write(
            x,
            chartGrid.vitalBottom + (respirationIndex % 2 === 0 ? 0.5 : 1.5),
            String(record.respiration),
            chartColors.red
        );
        respirationIndex++;
    }
    if (
        record.cooling &&
        record.temperature !== null &&
        !record.interruption &&
        isOnScale('temperature', record.temperature) &&
        isOnScale('temperature', record.cooling.temperature)
    ) {
        const base = pointOf(index, 'temperature', record.temperature);
        const followUp = pointOf(index, 'temperature', record.cooling.temperature);
        chart.add(
            line(base, followUp, { stroke: chartColors.red, lineWidth: 1.25, lineDash: [3, 3] }, 3)
        );
        chart.add(
            tip(
                circle(
                    followUp,
                    4.2,
                    { fill: 'transparent', stroke: chartColors.red, lineWidth: 1.5 },
                    6
                ),
                details(
                    record,
                    '降温后复测',
                    `${record.cooling.temperature.toFixed(1)} ℃`,
                    record.cooling.measuredAt
                )
            )
        );
    }
    for (const series of seriesOrder) {
        const value = record[series];
        if (value === null || isOnScale(series, value) || record.interruption) {
            continue;
        }
        const above = value > seriesBounds[series][1];
        const edge =
            series === 'painScore'
                ? chartGrid.painTop
                : above
                  ? chartGrid.vitalTop
                  : chartGrid.vitalBottom;
        chart.add(
            tip(
                text(
                    { x, y: gridY(edge + (above ? 0.3 : -0.3)) },
                    above ? '↑' : '↓',
                    {
                        fill: seriesColors[series],
                        fontSize: 13,
                        align: 'center',
                        verticalAlign: 'middle',
                    },
                    6
                ),
                details(record, seriesNames[series], `${value}（超出图面刻度）`)
            )
        );
    }
    return respirationIndex;
}

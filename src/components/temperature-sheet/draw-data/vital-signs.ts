import type { ReadingPoint, ChartDay } from '../chart-model';
import { seriesSegments } from '../chart-model';
import { chartColors } from '../draw-base';
import { circle, cross, line, text } from '../draw-tools';
import type { DrawingContext } from './drawing-context';
import { seriesOrder, seriesColors, seriesNames, temperatureSites } from './series-style';

/**
 * @description 绘制体温、脉搏、心率及疼痛曲线与标记
 * @remarks 使用数据规则给出的连续段，保留重合点、测温部位及心率重合省略规则。
 * @param context 当前页绘图上下文
 * @param days 当前页日期与记录
 * @param pulseSegments 已计算的脉搏连续段
 * @param heartSegments 已计算的心率连续段
 */
export function drawVitalSigns(
    context: DrawingContext,
    days: ChartDay[],
    pulseSegments: ReadingPoint[][],
    heartSegments: ReadingPoint[][]
) {
    const { chart, pointOf, tip, details } = context;
    for (const series of seriesOrder) {
        const segments =
            series === 'pulse'
                ? pulseSegments
                : series === 'heartRate'
                  ? heartSegments
                  : seriesSegments(days, series);
        for (const segment of segments) {
            for (const [index, previous] of segment.slice(0, -1).entries()) {
                const next = segment[index + 1];
                if (
                    series === 'heartRate' &&
                    previous.record.pulse === previous.value &&
                    next.record.pulse === next.value
                ) {
                    continue;
                }
                chart.add(
                    line(
                        pointOf(previous.index, series, previous.value),
                        pointOf(next.index, series, next.value),
                        { stroke: seriesColors[series], lineWidth: 1.6 },
                        2
                    )
                );
            }
            for (const { index, record, value } of segment) {
                if (series === 'heartRate' && value === record.pulse) {
                    continue;
                }
                const point = pointOf(index, series, value);
                const temperature = record.temperature;
                const overlapsTemperature =
                    series === 'pulse' &&
                    temperature !== null &&
                    Math.abs(point.y - pointOf(index, 'temperature', temperature).y) < 0.01;
                const isHollow =
                    series === 'heartRate' ||
                    overlapsTemperature ||
                    (series === 'temperature' && record.temperatureSite === 'rectal');
                const marker =
                    series === 'temperature' && record.temperatureSite === 'axillary'
                        ? cross(point, chartColors.blue, 3.5)
                        : series === 'temperature' && !record.temperatureSite
                          ? text(
                                point,
                                '◆',
                                {
                                    fill: chartColors.blue,
                                    fontSize: 11,
                                    align: 'center',
                                    verticalAlign: 'middle',
                                },
                                5
                            )
                          : circle(
                                point,
                                overlapsTemperature ? 5.5 : isHollow ? 3.8 : 3.3,
                                {
                                    fill: isHollow ? 'transparent' : seriesColors[series],
                                    stroke: seriesColors[series],
                                    lineWidth: isHollow ? 1.5 : 1,
                                },
                                overlapsTemperature ? 6 : 4
                            );
                const name =
                    series === 'temperature' && record.temperatureSite
                        ? temperatureSites[record.temperatureSite]
                        : seriesNames[series];
                const detail =
                    series === 'temperature'
                        ? `${value.toFixed(1)} ℃`
                        : series === 'painScore'
                          ? `${value} 分`
                          : `${value} 次/分`;
                chart.add(tip(marker, details(record, name, detail)));
            }
        }
    }
}

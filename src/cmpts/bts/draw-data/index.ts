import { Group, Polygon, type Element } from 'zrender';
import type { HospitalEvent, SlotRecord, TemperatureSite } from '../../../../shared/temperature-sheet';
import { chartColors, chartGrid, type ChartLayout, summaryRows } from '../draw-base';
import { circle, cross, line, text, type Point } from '../draw-tools';
import { isOnScale, seriesBounds, seriesSegments, type ChartDay, type SeriesName } from '../chart-model';

const eventNames = {
    admission: '入院', transfer_in: '转入', transfer_out: '转出', operation: '手术',
    delivery: '分娩', discharge: '出院', death: '死亡', return: '抱回',
};
const interruptionNames = { refused: '拒测', away: '离院', unmeasurable: '体温不升' };
const temperatureSites: Record<TemperatureSite, string> = { axillary: '腋温', oral: '口温', rectal: '肛温' };
const seriesNames: Record<SeriesName, string> = {
    temperature: '体温', pulse: '脉搏', heartRate: '心率', painScore: '疼痛评分',
};
const seriesColors = {
    temperature: chartColors.blue, pulse: chartColors.red,
    heartRate: chartColors.red, painScore: chartColors.black,
};
const seriesOrder = ['temperature', 'pulse', 'heartRate', 'painScore'] as const;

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

const chineseDigits = '零一二三四五六七八九';

function chineseNumber(value: number) {
    const tens = Math.floor(value / 10);
    const units = value % 10;
    if (!tens) {
        return chineseDigits[units];
    }
    const prefix = tens === 1 ? '' : chineseDigits[tens];
    const suffix = units === 0 ? '' : chineseDigits[units];
    return prefix + '十' + suffix;
}

/** @description 竖排文字使用中文时分，悬浮提示保留原始时钟格式 */
function eventDescription(event: HospitalEvent) {
    const name = eventNames[event.kind];
    if (event.kind === 'operation') {
        return { label: name, tooltip: name };
    }
    const clock = event.occurredAt.slice(11, 16);
    const tooltip = name + ' ' + clock;
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock)) {
        return { label: name, tooltip };
    }
    const [hour, minute] = clock.split(':').map(Number);
    const minutePrefix = minute > 0 && minute < 10 ? '零' : '';
    const label = name + '︱' + chineseNumber(hour) + '时' + minutePrefix + chineseNumber(minute) + '分';
    return { label, tooltip };
}

/**
 * @description 绘制普通住院版测量、事件、日期和底栏记录
 * @remarks 常规点独立成系列，降温复测直接关联单个体温点，呼吸和日记录只显示文本。
 * @param chart 当前绘图页的元素组
 * @param layout 图面尺寸
 * @param days 当前页的日期
 * @param hover 提示显示或隐藏的回调
 */
export function drawData(chart: Group, { unit }: ChartLayout, days: ChartDay[], hover: (tip: ChartTip | null) => void) {
    const gridX = (column: number) => 1 + column * unit;
    const gridY = (row: number) => 1 + row * unit;
    const center = (index: number) => gridX(chartGrid.labelWidth + index + .5);
    const pointOf = (index: number, series: SeriesName, value: number) => ({
        x: center(index), y: gridY(ordinate(series, value)),
    });
    const tip = (element: Element, content: string) => {
        element.on('mouseover', event => hover({ x: event.offsetX, y: event.offsetY, content }));
        element.on('mouseout', () => hover(null));
        return element;
    };
    const write = (x: number, row: number, label: string, fill = chartColors.ink, maxWidth?: number) => {
        if (label) {
            const element = text({ x, y: gridY(row) }, label, {
                fill, fontSize: 12, align: 'center', verticalAlign: 'middle',
                width: maxWidth, overflow: maxWidth ? 'truncate' : undefined,
            });
            chart.add(maxWidth ? tip(element, label) : element);
        }
    };
    const details = (record: SlotRecord, name: string, value: string, measuredAt = record.measuredAt) => {
        const timeLine = measuredAt ? `\n实测 ${measuredAt.replace('T', ' ')}` : '';
        const hour = String(record.hour).padStart(2, '0');
        return `${name} ${value}\n${record.date} · ${hour}:00${timeLine}`;
    };

    const flatSlots = days.flatMap(day => day.slots);
    const pulseSegments = seriesSegments(days, 'pulse');
    const heartSegments = seriesSegments(days, 'heartRate');
    // 只有心率、脉搏在同一对时段都有连续线段时，才填充两条线之间的区域。
    const pulseEdges = new Set(pulseSegments.flatMap(segment => segment.slice(1).map((point, index) => `${segment[index].index}/${point.index}`)));
    for (const segment of heartSegments) {
        for (const [index, right] of segment.slice(1).entries()) {
            const left = segment[index];
            if (!pulseEdges.has(`${left.index}/${right.index}`) || left.record.pulse === null || right.record.pulse === null) {
                continue;
            }
            const startPulse = left.record.pulse;
            const endPulse = right.record.pulse;
            const leftDeficit = left.value - startPulse;
            const rightDeficit = right.value - endPulse;
            if (leftDeficit <= 0 && rightDeficit <= 0) {
                continue;
            }
            // 两线相交时截取心率高于脉搏的一侧，避免把反向差值也填色。
            const crossing = leftDeficit / (leftDeficit - rightDeficit);
            const start = leftDeficit < 0 ? crossing : 0;
            const end = rightDeficit < 0 ? crossing : 1;
            const interpolate = (a: Point, b: Point, t: number) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
            const heartLeft = pointOf(left.index, 'heartRate', left.value);
            const heartRight = pointOf(right.index, 'heartRate', right.value);
            const pulseLeft = pointOf(left.index, 'pulse', startPulse);
            const pulseRight = pointOf(right.index, 'pulse', endPulse);
            const points = [
                interpolate(heartLeft, heartRight, start), interpolate(heartLeft, heartRight, end),
                interpolate(pulseLeft, pulseRight, end), interpolate(pulseLeft, pulseRight, start),
            ];
            const minX = Math.min(...points.map(point => point[0]));
            const maxX = Math.max(...points.map(point => point[0]));
            const minY = Math.min(...points.map(point => point[1]));
            const maxY = Math.max(...points.map(point => point[1]));
            const hatching = new Group();
            hatching.setClipPath(new Polygon({ shape: { points } }));
            // 全页共用 x + y = 常数的 45° 线族，间距固定，跨线段接缝也能对齐。
            for (let diagonal = Math.ceil((minX + minY) / 8) * 8; diagonal <= maxX + maxY; diagonal += 8) {
                hatching.add(line({ x: minX, y: diagonal - minX }, { x: maxX, y: diagonal - maxX },
                    { stroke: chartColors.red, opacity: .55, lineWidth: .75 }, 1));
            }
            chart.add(hatching);
        }
    }

    for (const series of seriesOrder) {
        const segments = series === 'pulse' ? pulseSegments : series === 'heartRate' ? heartSegments : seriesSegments(days, series);
        for (const segment of segments) {
            for (const [index, previous] of segment.slice(0, -1).entries()) {
                const next = segment[index + 1];
                if (series === 'heartRate' && previous.record.pulse === previous.value && next.record.pulse === next.value) {
                    continue;
                }
                chart.add(line(pointOf(previous.index, series, previous.value), pointOf(next.index, series, next.value),
                    { stroke: seriesColors[series], lineWidth: 1.6 }, 2));
            }
            for (const { index, record, value } of segment) {
                if (series === 'heartRate' && value === record.pulse) {
                    continue;
                }
                const point = pointOf(index, series, value);
                const temperature = record.temperature;
                const overlapsTemperature = series === 'pulse' && temperature !== null &&
                    Math.abs(point.y - pointOf(index, 'temperature', temperature).y) < .01;
                const isHollow = series === 'heartRate' || overlapsTemperature
                    || (series === 'temperature' && record.temperatureSite === 'rectal');
                const marker = series === 'temperature' && record.temperatureSite === 'axillary'
                    ? cross(point, chartColors.blue, 3.5)
                    : series === 'temperature' && !record.temperatureSite
                        ? text(point, '◆', { fill: chartColors.blue, fontSize: 11, align: 'center', verticalAlign: 'middle' }, 5)
                        : circle(point, overlapsTemperature ? 5.5 : isHollow ? 3.8 : 3.3, {
                            fill: isHollow ? 'transparent' : seriesColors[series],
                            stroke: seriesColors[series], lineWidth: isHollow ? 1.5 : 1,
                        }, overlapsTemperature ? 6 : 4);
                const name = series === 'temperature' && record.temperatureSite ? temperatureSites[record.temperatureSite] : seriesNames[series];
                const detail = series === 'temperature' ? `${value.toFixed(1)} ℃`
                    : series === 'painScore' ? `${value} 分` : `${value} 次/分`;
                chart.add(tip(marker, details(record, name, detail)));
            }
        }
    }

    let respirationIndex = 0;
    for (const [index, { record, events }] of flatSlots.entries()) {
        const x = center(index);
        if (events.length) {
            const descriptions = events.map(eventDescription);
            const vertical = `${Array.from(descriptions[0].label).join('\n')}${events.length > 1 ? '\n…' : ''}`;
            chart.add(tip(text({ x, y: gridY(chartGrid.vitalTop + .25) }, vertical, {
                fill: chartColors.red, fontWeight: 'bold', fontSize: 11, lineHeight: 12, align: 'center',
            }, 6), descriptions.map(description => description.tooltip).join('\n')));
        }
        if (!record) {
            continue;
        }
        if (record.interruption || record.note) {
            const note = [record.interruption ? interruptionNames[record.interruption] : '', record.note].filter(Boolean).join(' ');
            const shortened = Array.from(note).slice(0, 4).join('');
            chart.add(tip(text({ x, y: gridY(48.25) }, Array.from(shortened).join('\n'), {
                fill: record.interruption ? chartColors.red : chartColors.blue,
                fontSize: 11, lineHeight: 11, align: 'center',
            }, 6), note));
        }
        if (record.respiration !== null && record.interruption !== 'refused' && record.interruption !== 'away') {
            // 每页第一条实测呼吸写在上方，缺格不改变交错顺序。
            write(x, chartGrid.vitalBottom + (respirationIndex % 2 === 0 ? .5 : 1.5),
                String(record.respiration), chartColors.red);
            respirationIndex++;
        }
        if (record.cooling && record.temperature !== null && !record.interruption
            && isOnScale('temperature', record.temperature) && isOnScale('temperature', record.cooling.temperature)) {
            const base = pointOf(index, 'temperature', record.temperature);
            const followUp = pointOf(index, 'temperature', record.cooling.temperature);
            chart.add(line(base, followUp, { stroke: chartColors.red, lineWidth: 1.25, lineDash: [3, 3] }, 3));
            chart.add(tip(circle(followUp, 4.2, { fill: 'transparent', stroke: chartColors.red, lineWidth: 1.5 }, 6),
                details(record, '降温后复测', `${record.cooling.temperature.toFixed(1)} ℃`, record.cooling.measuredAt)));
        }
        for (const series of seriesOrder) {
            const value = record[series];
            if (value === null || isOnScale(series, value) || record.interruption) {
                continue;
            }
            const above = value > seriesBounds[series][1];
            const edge = series === 'painScore' ? chartGrid.painTop : above ? chartGrid.vitalTop : chartGrid.vitalBottom;
            chart.add(tip(text({ x, y: gridY(edge + (above ? .3 : -.3)) }, above ? '↑' : '↓',
                { fill: seriesColors[series], fontSize: 13, align: 'center', verticalAlign: 'middle' }, 6),
            details(record, seriesNames[series], `${value}（超出图面刻度）`)));
        }
    }
    for (const [index, day] of days.entries()) {
        if (day.dayInHospital === null) {
            continue;
        }
        const x = gridX(chartGrid.labelWidth + index * 6 + 3);
        write(x, .5, index === 0 || day.date.endsWith('-01') ? day.date : day.date.slice(5));
        write(x, 1.5, String(day.dayInHospital));
        write(x, 2.5, day.afterOperation, chartColors.red);
        write(x, 3.5, day.afterDelivery);
        const summary = day.summary;
        if (summary) {
            for (const [row, { value }] of summaryRows.entries()) {
                const content = value(summary);
                const y = chartGrid.summaryTop + row + .5;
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

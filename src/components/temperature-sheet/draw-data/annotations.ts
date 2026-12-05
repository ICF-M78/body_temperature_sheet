import type { HospitalEvent } from '../../../../shared/temperature-sheet';
import type { ChartDay } from '../chart-model';
import { chartColors, chartGrid } from '../draw-base';
import { text } from '../draw-tools';
import type { DrawingContext } from './drawing-context';

const eventNames = {
    admission: '入院',
    transfer_in: '转入',
    transfer_out: '转出',
    operation: '手术',
    delivery: '分娩',
    discharge: '出院',
    death: '死亡',
    return: '抱回',
};
const interruptionNames = { refused: '拒测', away: '离院', unmeasurable: '体温不升' };
const chineseDigits = '零一二三四五六七八九';

/** @description 将 0～59 的时分数字转换为中文 */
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
    const label =
        name + '︱' + chineseNumber(hour) + '时' + minutePrefix + chineseNumber(minute) + '分';
    return { label, tooltip };
}

/**
 * @description 绘制一个时段的住院事件与状态备注
 * @remarks 无测量记录也展示事件；同格多事件以省略号提示，完整内容保留在悬浮提示中。
 * @param context 当前页绘图上下文
 * @param index 时段在本页的位置，从 0 开始
 * @param slot 当前时段的事件与测量记录
 */
export function drawAnnotations(
    context: DrawingContext,
    index: number,
    { record, events }: ChartDay['slots'][number]
) {
    const { chart, center, gridY, tip } = context;
    const x = center(index);
    if (events.length) {
        const descriptions = events.map(eventDescription);
        const vertical = `${Array.from(descriptions[0].label).join('\n')}${events.length > 1 ? '\n…' : ''}`;
        chart.add(
            tip(
                text(
                    { x, y: gridY(chartGrid.vitalTop + 0.25) },
                    vertical,
                    {
                        fill: chartColors.red,
                        fontWeight: 'bold',
                        fontSize: 11,
                        lineHeight: 12,
                        align: 'center',
                    },
                    6
                ),
                descriptions.map(description => description.tooltip).join('\n')
            )
        );
    }
    if (!record) {
        return;
    }
    if (record.interruption || record.note) {
        const note = [
            record.interruption ? interruptionNames[record.interruption] : '',
            record.note,
        ]
            .filter(Boolean)
            .join(' ');
        const shortened = Array.from(note).slice(0, 4).join('');
        chart.add(
            tip(
                text(
                    { x, y: gridY(48.25) },
                    Array.from(shortened).join('\n'),
                    {
                        fill: record.interruption ? chartColors.red : chartColors.blue,
                        fontSize: 11,
                        lineHeight: 11,
                        align: 'center',
                    },
                    6
                ),
                note
            )
        );
    }
}

import { chartHours } from '../../../shared/temperature-sheet.ts';
import type {
    DailySummary,
    HospitalEvent,
    SlotRecord,
    TemperatureSheetData,
} from '../../../shared/temperature-sheet.ts';

export const daysPerPage = 7;
const millisecondsPerDay = 86_400_000;

export interface ChartDay {
    date: string;
    dayInHospital: number | null;
    afterOperation: string;
    afterDelivery: string;
    summary: DailySummary | null;
    slots: { hour: SlotRecord['hour']; record: SlotRecord | null; events: HospitalEvent[] }[];
}

/** @description 使用 UTC 计算日历差值，避免运行环境的夏令时影响日期列 */
function dayNumber(date: string): number {
    return Date.parse(`${date}T00:00:00Z`) / millisecondsPerDay;
}

/** @description 从入院日加上自然日偏移 */
function addDays(date: string, offset: number): string {
    return new Date((dayNumber(date) + offset) * millisecondsPerDay).toISOString().slice(0, 10);
}

/** @description 获取有记录的最后一日，出院时保留至出院当天 */
export function lastChartDate(sheet: TemperatureSheetData): string {
    if (sheet.stay.dischargedOn) {
        return sheet.stay.dischargedOn;
    }
    return [sheet.measurements, sheet.events, sheet.summaries]
        .flatMap(records => records.map(record => record.date))
        .reduce((latest, date) => (date > latest ? date : latest), sheet.stay.admittedOn);
}

/** @description 计算体温单总页数 */
export function countChartPages(sheet: TemperatureSheetData): number {
    const elapsedDays = dayNumber(lastChartDate(sheet)) - dayNumber(sheet.stay.admittedOn);
    return Math.max(1, Math.floor(elapsedDays / daysPerPage) + 1);
}

/** @description 计算事件次日起的第 1～14 天，重叠时先写较晚的手术 */
function daysAfter(date: string, events: HospitalEvent[]): string {
    const day = dayNumber(date);
    return events
        .map(event => day - dayNumber(event.occurredAt.slice(0, 10)))
        .filter(days => days >= 1 && days <= 14)
        .sort((a, b) => a - b)
        .join('/');
}

/**
 * @description 根据住院日期构建固定七天的绘图页
 * @remarks 键由显示日期和时段组成，缺测保留空格，不影响其他记录的位置。
 * @param sheet 查询得到的体温单
 * @param page 从 1 开始的页面序号
 * @returns 按横轴顺序排列的七天
 * @throws 数据中出现两个常规记录占用同一格时抛出错误
 */
export function makeChartWeek(sheet: TemperatureSheetData, page: number): ChartDay[] {
    const records = new Map<string, SlotRecord>();
    const startsAt = (page - 1) * daysPerPage;
    const lastDate = lastChartDate(sheet);
    for (const record of sheet.measurements) {
        const key = `${record.date}/${record.hour}`;
        if (records.has(key)) {
            throw new Error(`体温单存在重复时段 ${key}`);
        }
        records.set(key, record);
    }
    const eventsBySlot = new Map<string, HospitalEvent[]>();
    for (const event of sheet.events) {
        const key = `${event.date}/${event.hour}`;
        const existing = eventsBySlot.get(key) ?? [];
        existing.push(event);
        eventsBySlot.set(key, existing);
    }
    const surgeries = sheet.events.filter(event => event.kind === 'operation');
    const deliveries = sheet.events.filter(event => event.kind === 'delivery');
    const summaries = new Map(sheet.summaries.map(day => [day.date, day]));
    return Array.from({ length: daysPerPage }, (_, index) => {
        const offset = startsAt + index;
        const date = addDays(sheet.stay.admittedOn, offset);
        const withinStay = date <= lastDate;
        return {
            date,
            dayInHospital: withinStay ? offset + 1 : null,
            afterOperation: withinStay ? daysAfter(date, surgeries) : '',
            afterDelivery: withinStay ? daysAfter(date, deliveries) : '',
            summary: withinStay ? (summaries.get(date) ?? null) : null,
            slots: chartHours.map(hour => ({
                hour,
                record: withinStay ? (records.get(`${date}/${hour}`) ?? null) : null,
                events: withinStay ? (eventsBySlot.get(`${date}/${hour}`) ?? []) : [],
            })),
        };
    });
}

export type SeriesName = 'temperature' | 'pulse' | 'heartRate' | 'painScore';
export interface ReadingPoint {
    index: number;
    value: number;
    record: SlotRecord;
}

export const seriesBounds = {
    temperature: [34, 42],
    pulse: [20, 180],
    heartRate: [20, 180],
    painScore: [0, 10],
} as const;

/** @description 判断读数是否落在该系列的绘图刻度内 */
export function isOnScale(series: SeriesName, value: number): boolean {
    const [min, max] = seriesBounds[series];
    return value >= min && value <= max;
}

/** @description 按相邻有效记录分段，明确中断或刻度外读数都不会形成连线 */
export function seriesSegments(days: ChartDay[], series: SeriesName): ReadingPoint[][] {
    const segments: ReadingPoint[][] = [];
    let current: ReadingPoint[] = [];
    for (const [index, { record }] of days.flatMap(day => day.slots).entries()) {
        if (!record) {
            continue;
        }
        const interrupted =
            record.interruption === 'refused' ||
            record.interruption === 'away' ||
            (record.interruption === 'unmeasurable' && series !== 'painScore');
        const value = record[series];
        if (interrupted || (value !== null && !isOnScale(series, value))) {
            current = [];
            continue;
        }
        if (value !== null) {
            if (!current.length) {
                segments.push(current);
            }
            current.push({ index, value, record });
        }
    }
    return segments;
}

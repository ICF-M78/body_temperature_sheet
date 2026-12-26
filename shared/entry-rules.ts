/**
 * 体温单录入规则：时段归属、数值范围与保存前校验。
 *
 * 本文件不依赖浏览器或 Vue，录入页面、本地存储和以后自建的后端都可以复用。
 * 校验结果分两级：
 * - error：数据不能保存，例如格式错误、明显不可能的读数、记录落在住院期外。
 * - warning：可能真实但需要护士二次确认，例如超出图上刻度、实测时间与时段不符。
 *
 * `entryLimits` 中的阈值是本项目的默认值，尚未经过医院业务确认，接入时按实际规范调整。
 */
import {
    chartHours,
    type ChartHour,
    type DailySummary,
    type HospitalEvent,
    type HospitalEventKind,
    type HospitalStay,
    type Interruption,
    type SlotRecord,
    type TemperatureSite,
} from './temperature-sheet.ts';

export type IssueLevel = 'error' | 'warning';

export interface EntryIssue {
    level: IssueLevel;
    /**
     * 问题所在位置，供界面定位。格式示例：
     * `stay.patientName`、`slot.10.temperature`、`event.0.occurredAt`、`summary.urineMl`、`day`。
     */
    field: string;
    message: string;
}

/** 单日录入内容。保存时整体替换该日期的常规测量、事件和底部日记录。 */
export interface DayEntry {
    measurements: SlotRecord[];
    events: HospitalEvent[];
    summary: DailySummary | null;
}

/** 保存被拒绝时抛出，`issues` 只包含 error 级问题。 */
export class EntryValidationError extends Error {
    readonly issues: EntryIssue[];
    constructor(issues: EntryIssue[]) {
        super(issues[0]?.message ?? '录入内容未通过校验');
        this.name = 'EntryValidationError';
        this.issues = issues;
    }
}

/**
 * 录入阈值。`hard` 之外直接拒绝保存，`chart` 来自绘图刻度，超出时要求确认。
 * 硬性上下限为项目默认值，待医院确认。
 */
export const entryLimits = {
    temperature: { hard: [25, 45], chart: [34, 42], decimals: 1 },
    pulse: { hard: [0, 300], chart: [20, 180], decimals: 0 },
    heartRate: { hard: [0, 300], chart: [20, 180], decimals: 0 },
    respiration: { hard: [0, 100], decimals: 0 },
    painScore: { hard: [0, 10], decimals: 0 },
    weightKg: { hard: [0, 500], decimals: 2 },
    heightCm: { hard: [0, 300], decimals: 1 },
    millilitres: { hard: [0, 100_000], decimals: 0 },
    count: { hard: [0, 100], decimals: 0 },
} as const;

/** 与 database/schema.sql 中 NVARCHAR 长度一致。 */
export const textLimits = {
    admissionNo: 50,
    patientName: 80,
    sex: 12,
    age: 20,
    department: 80,
    bedNo: 20,
    note: 100,
    bloodPressure: 30,
    stool: 30,
    urineNote: 30,
    oxygenSaturation: 30,
} as const;

export const temperatureSiteLabels: Record<TemperatureSite, string> = {
    axillary: '腋温',
    oral: '口温',
    rectal: '肛温',
};

export const interruptionLabels: Record<Interruption, string> = {
    refused: '拒测',
    away: '外出',
    unmeasurable: '体温不升',
};

export const eventKindLabels: Record<HospitalEventKind, string> = {
    admission: '入院',
    transfer_in: '转入',
    transfer_out: '转出',
    operation: '手术',
    delivery: '分娩',
    discharge: '出院',
    death: '死亡',
    return: '抱回',
};

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const dateTimePattern = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})$/;
const timePattern = /^(\d{2}):(\d{2})$/;
const numberPattern = /^-?\d+(?:\.\d+)?$/;

/** @description 判断是否为真实存在的 `YYYY-MM-DD` 日期 */
export function isValidDate(value: string): boolean {
    if (!datePattern.test(value)) {
        return false;
    }
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** @description 判断是否为 `YYYY-MM-DDTHH:mm:ss` 本地业务时间 */
export function isValidDateTime(value: string): boolean {
    const match = dateTimePattern.exec(value);
    return (
        match !== null &&
        isValidDate(match[1]) &&
        Number(match[2]) < 24 &&
        Number(match[3]) < 60 &&
        Number(match[4]) < 60
    );
}

/** @description 判断是否为 `HH:mm` */
export function isValidTime(value: string): boolean {
    const match = timePattern.exec(value);
    return match !== null && Number(match[1]) < 24 && Number(match[2]) < 60;
}

/**
 * @description 按实测时间推荐显示时段
 * @remarks 每个时段覆盖前后各两小时：0:00–3:59 归 2 点，4:00–7:59 归 6 点……20:00–23:59 归 22 点。
 * 所有窗口都在同一自然日内，因此显示日期始终等于实测日期。护士可以手动改到其他时段，
 * 此时校验给出 warning，确认后保存。
 */
export function suggestSlot(dateTime: string): { date: string; hour: ChartHour } {
    if (!isValidDateTime(dateTime)) {
        throw new Error(`实测时间格式不正确：${dateTime}`);
    }
    const hour = Number(dateTime.slice(11, 13));
    return { date: dateTime.slice(0, 10), hour: chartHours[Math.floor(hour / 4)] };
}

/** @description 拼接日期与 `HH:mm`，秒固定为 00 */
export function joinDateTime(date: string, time: string): string {
    return `${date}T${time}:00`;
}

/** @description 返回本地时间的 `YYYY-MM-DDTHH:mm:ss`，用于判断是否录入了未来时间 */
export function localNow(now: Date = new Date()): string {
    const pad = (value: number) => String(value).padStart(2, '0');
    return (
        `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
        `T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
    );
}

type NumberLimit = { hard: readonly [number, number]; decimals: number };

/**
 * @description 解析界面输入的数字，空白返回 null
 * @returns `value` 为解析结果；格式、范围或小数位不合法时 `issue` 给出原因
 */
export function parseNumber(
    raw: string,
    limit: NumberLimit,
    field: string,
    label: string
): { value: number | null; issue: EntryIssue | null } {
    const text = raw.trim();
    if (!text) {
        return { value: null, issue: null };
    }
    const error = (message: string) => ({
        value: null,
        issue: { level: 'error' as const, field, message },
    });
    if (!numberPattern.test(text)) {
        return error(`${label}请输入数字`);
    }
    const decimals = text.split('.')[1]?.length ?? 0;
    if (decimals > limit.decimals) {
        return error(
            limit.decimals === 0
                ? `${label}应为整数`
                : `${label}最多保留 ${limit.decimals} 位小数`
        );
    }
    const value = Number(text);
    const [min, max] = limit.hard;
    if (value < min || value > max) {
        return error(`${label} ${text} 超出可录入范围 ${min}～${max}`);
    }
    return { value, issue: null };
}

function maxLength(
    issues: EntryIssue[],
    value: string | null,
    limit: number,
    field: string,
    label: string
) {
    if (value !== null && value.length > limit) {
        issues.push({ level: 'error', field, message: `${label}最多 ${limit} 个字符` });
    }
}

function numberIssues(
    issues: EntryIssue[],
    value: number | null,
    limit: NumberLimit & { chart?: readonly [number, number] },
    field: string,
    label: string
) {
    if (value === null) {
        return;
    }
    const parsed = parseNumber(String(value), limit, field, label);
    if (parsed.issue) {
        issues.push(parsed.issue);
        return;
    }
    if (limit.chart && (value < limit.chart[0] || value > limit.chart[1])) {
        issues.push({
            level: 'warning',
            field,
            message: `${label} ${value} 超出图上刻度 ${limit.chart[0]}～${limit.chart[1]}，将以箭头标记并中断曲线`,
        });
    }
}

/** @description 住院期内可录入的最后日期：已出院取出院日，在院取今天 */
export function lastEntryDate(stay: HospitalStay, today: string): string {
    return stay.dischargedOn ?? today;
}

/**
 * @description 校验住院信息
 * @param existing 修改已有住院时传入当前体温单数据，检查日期调整后是否有记录落到住院期外
 */
export function validateStay(
    stay: HospitalStay,
    existing?: { measurements: SlotRecord[]; events: HospitalEvent[]; summaries: DailySummary[] }
): EntryIssue[] {
    const issues: EntryIssue[] = [];
    const required = (value: string, field: string, label: string) => {
        if (!value.trim()) {
            issues.push({ level: 'error', field, message: `请填写${label}` });
        }
    };
    required(stay.admissionNo, 'stay.admissionNo', '住院号');
    required(stay.patientName, 'stay.patientName', '姓名');
    if (stay.admissionNo !== stay.admissionNo.trim()) {
        issues.push({
            level: 'error',
            field: 'stay.admissionNo',
            message: '住院号首尾不能有空格',
        });
    }
    maxLength(issues, stay.admissionNo, textLimits.admissionNo, 'stay.admissionNo', '住院号');
    maxLength(issues, stay.patientName, textLimits.patientName, 'stay.patientName', '姓名');
    maxLength(issues, stay.sex, textLimits.sex, 'stay.sex', '性别');
    maxLength(issues, stay.age, textLimits.age, 'stay.age', '年龄');
    maxLength(issues, stay.department, textLimits.department, 'stay.department', '科别');
    maxLength(issues, stay.bedNo, textLimits.bedNo, 'stay.bedNo', '床号');
    if (!isValidDate(stay.admittedOn)) {
        issues.push({ level: 'error', field: 'stay.admittedOn', message: '请填写有效的入院日期' });
        return issues;
    }
    if (stay.dischargedOn !== null) {
        if (!isValidDate(stay.dischargedOn)) {
            issues.push({
                level: 'error',
                field: 'stay.dischargedOn',
                message: '出院日期格式不正确',
            });
            return issues;
        }
        if (stay.dischargedOn < stay.admittedOn) {
            issues.push({
                level: 'error',
                field: 'stay.dischargedOn',
                message: '出院日期不能早于入院日期',
            });
        }
    }
    if (existing) {
        const dates = [
            ...existing.measurements.map(record => record.date),
            ...existing.events.map(event => event.date),
            ...existing.summaries.map(summary => summary.date),
        ];
        const outside = dates.filter(
            date => date < stay.admittedOn || (stay.dischargedOn !== null && date > stay.dischargedOn)
        );
        if (outside.length) {
            const sorted = [...new Set(outside)].sort();
            issues.push({
                level: 'error',
                field: stay.dischargedOn !== null ? 'stay.dischargedOn' : 'stay.admittedOn',
                message: `调整后 ${sorted.join('、')} 的已录入记录将落在住院期外，请先删除或改到住院期内`,
            });
        }
    }
    return issues;
}

/**
 * @description 校验单日录入内容
 * @param stay 所属住院
 * @param date 录入的显示日期
 * @param entry 当天全部常规测量、事件和底部日记录
 * @param now 当前本地时间 `YYYY-MM-DDTHH:mm:ss`，用于拒绝未来时间
 */
export function validateDayEntry(
    stay: HospitalStay,
    date: string,
    entry: DayEntry,
    now: string = localNow()
): EntryIssue[] {
    const issues: EntryIssue[] = [];
    const today = now.slice(0, 10);
    if (!isValidDate(date)) {
        return [{ level: 'error', field: 'day', message: '录入日期格式不正确' }];
    }
    if (date < stay.admittedOn) {
        issues.push({ level: 'error', field: 'day', message: '录入日期早于入院日期' });
    }
    if (stay.dischargedOn !== null && date > stay.dischargedOn) {
        issues.push({ level: 'error', field: 'day', message: '录入日期晚于出院日期' });
    }
    if (date > today) {
        issues.push({ level: 'error', field: 'day', message: '不能录入今天之后的日期' });
    }
    const seenHours = new Set<number>();
    for (const record of entry.measurements) {
        const prefix = `slot.${record.hour}`;
        if (record.date !== date) {
            issues.push({
                level: 'error',
                field: prefix,
                message: `${record.hour} 点记录的日期 ${record.date} 与录入日期不一致`,
            });
        }
        if (!chartHours.includes(record.hour)) {
            issues.push({ level: 'error', field: prefix, message: `时段 ${record.hour} 不存在` });
            continue;
        }
        if (seenHours.has(record.hour)) {
            issues.push({
                level: 'error',
                field: prefix,
                message: `${record.hour} 点已有一条常规记录，同一时段只能保存一条`,
            });
        }
        seenHours.add(record.hour);
        issues.push(...validateSlotRecord(record, now));
    }
    const seenEvents = new Set<string>();
    entry.events.forEach((event, index) => {
        const key = `${event.hour}/${event.kind}/${event.occurredAt}`;
        if (seenEvents.has(key)) {
            issues.push({
                level: 'error',
                field: `event.${index}`,
                message: `${eventKindLabels[event.kind] ?? event.kind}事件重复录入`,
            });
        }
        seenEvents.add(key);
        issues.push(...validateEvent(stay, date, event, index, now));
    });
    if (entry.summary) {
        issues.push(...validateSummary(entry.summary, date));
    }
    return issues;
}

/** @description 校验一条常规测量，字段前缀为 `slot.<时段>` */
export function validateSlotRecord(record: SlotRecord, now: string = localNow()): EntryIssue[] {
    const issues: EntryIssue[] = [];
    const prefix = `slot.${record.hour}`;
    const label = `${record.hour} 点`;
    if (record.measuredAt !== null) {
        if (!isValidDateTime(record.measuredAt)) {
            issues.push({
                level: 'error',
                field: `${prefix}.measuredAt`,
                message: `${label}实测时间格式不正确`,
            });
        } else {
            if (record.measuredAt > now) {
                issues.push({
                    level: 'error',
                    field: `${prefix}.measuredAt`,
                    message: `${label}实测时间晚于当前时间`,
                });
            }
            const suggested = suggestSlot(record.measuredAt);
            if (suggested.date !== record.date || suggested.hour !== record.hour) {
                issues.push({
                    level: 'warning',
                    field: `${prefix}.measuredAt`,
                    message: `${label}的实测时间 ${record.measuredAt.slice(11, 16)} 按规则应归 ${suggested.hour} 点，确认人工指定为 ${record.hour} 点`,
                });
            }
        }
    }
    numberIssues(issues, record.temperature, entryLimits.temperature, `${prefix}.temperature`, `${label}体温`);
    numberIssues(issues, record.pulse, entryLimits.pulse, `${prefix}.pulse`, `${label}脉搏`);
    numberIssues(issues, record.heartRate, entryLimits.heartRate, `${prefix}.heartRate`, `${label}心率`);
    numberIssues(issues, record.respiration, entryLimits.respiration, `${prefix}.respiration`, `${label}呼吸`);
    numberIssues(issues, record.painScore, entryLimits.painScore, `${prefix}.painScore`, `${label}疼痛评分`);
    maxLength(issues, record.note, textLimits.note, `${prefix}.note`, `${label}备注`);

    if (record.temperatureSite !== null && record.temperature === null) {
        issues.push({
            level: 'error',
            field: `${prefix}.temperatureSite`,
            message: `${label}选择了测量部位但未填写体温`,
        });
    }
    if (record.temperature !== null && record.temperatureSite === null) {
        issues.push({
            level: 'warning',
            field: `${prefix}.temperatureSite`,
            message: `${label}未选择测量部位，图上将显示为“部位未注明”`,
        });
    }
    if (record.pulse !== null && record.heartRate !== null && record.pulse > record.heartRate) {
        issues.push({
            level: 'warning',
            field: `${prefix}.pulse`,
            message: `${label}脉搏 ${record.pulse} 高于心率 ${record.heartRate}，请核对`,
        });
    }
    if (record.interruption === 'refused' || record.interruption === 'away') {
        const filled = [
            record.temperature !== null && '体温',
            record.pulse !== null && '脉搏',
            record.heartRate !== null && '心率',
            record.respiration !== null && '呼吸',
            record.painScore !== null && '疼痛评分',
        ].filter(Boolean);
        if (filled.length) {
            issues.push({
                level: 'warning',
                field: `${prefix}.interruption`,
                message: `${label}已标记“${interruptionLabels[record.interruption]}”，仍填写了${filled.join('、')}；图上这些曲线会在此处中断`,
            });
        }
    }
    if (record.interruption === 'unmeasurable' && record.temperature !== null) {
        issues.push({
            level: 'warning',
            field: `${prefix}.interruption`,
            message: `${label}已标记“体温不升”，仍填写了体温`,
        });
    }
    if (record.cooling) {
        const cooling = record.cooling;
        numberIssues(
            issues,
            cooling.temperature,
            entryLimits.temperature,
            `${prefix}.cooling`,
            `${label}降温复测体温`
        );
        if (record.temperature === null) {
            issues.push({
                level: 'error',
                field: `${prefix}.cooling`,
                message: `${label}填写了降温复测，但没有原体温`,
            });
        } else if (cooling.temperature >= record.temperature) {
            issues.push({
                level: 'warning',
                field: `${prefix}.cooling`,
                message: `${label}降温复测 ${cooling.temperature} 未低于原体温 ${record.temperature}`,
            });
        }
        if (record.interruption !== null) {
            issues.push({
                level: 'error',
                field: `${prefix}.cooling`,
                message: `${label}已标记“${interruptionLabels[record.interruption]}”，不能同时录入降温复测`,
            });
        }
        if (cooling.measuredAt !== null) {
            if (!isValidDateTime(cooling.measuredAt)) {
                issues.push({
                    level: 'error',
                    field: `${prefix}.coolingAt`,
                    message: `${label}复测时间格式不正确`,
                });
            } else {
                if (cooling.measuredAt > now) {
                    issues.push({
                        level: 'error',
                        field: `${prefix}.coolingAt`,
                        message: `${label}复测时间晚于当前时间`,
                    });
                }
                if (record.measuredAt !== null && cooling.measuredAt <= record.measuredAt) {
                    issues.push({
                        level: 'error',
                        field: `${prefix}.coolingAt`,
                        message: `${label}复测时间应晚于实测时间`,
                    });
                }
            }
        }
    }
    return issues;
}

function validateEvent(
    stay: HospitalStay,
    date: string,
    event: HospitalEvent,
    index: number,
    now: string
): EntryIssue[] {
    const issues: EntryIssue[] = [];
    const prefix = `event.${index}`;
    const label = eventKindLabels[event.kind];
    if (!label) {
        return [{ level: 'error', field: `${prefix}.kind`, message: '请选择事件类型' }];
    }
    if (event.date !== date) {
        issues.push({
            level: 'error',
            field: prefix,
            message: `${label}事件的显示日期与录入日期不一致`,
        });
    }
    if (!chartHours.includes(event.hour)) {
        issues.push({ level: 'error', field: `${prefix}.hour`, message: `${label}事件时段不正确` });
    }
    if (!isValidDateTime(event.occurredAt)) {
        issues.push({
            level: 'error',
            field: `${prefix}.occurredAt`,
            message: `请填写${label}事件的发生时间`,
        });
        return issues;
    }
    if (event.occurredAt > now) {
        issues.push({
            level: 'error',
            field: `${prefix}.occurredAt`,
            message: `${label}事件时间晚于当前时间`,
        });
    }
    const suggested = suggestSlot(event.occurredAt);
    if (suggested.date !== event.date || suggested.hour !== event.hour) {
        issues.push({
            level: 'warning',
            field: `${prefix}.hour`,
            message: `${label}事件时间 ${event.occurredAt.slice(11, 16)} 按规则应归 ${suggested.date === event.date ? '' : suggested.date + ' '}${suggested.hour} 点，确认人工指定为 ${event.hour} 点`,
        });
    }
    if (event.kind === 'admission' && event.date !== stay.admittedOn) {
        issues.push({
            level: 'warning',
            field: `${prefix}.kind`,
            message: `入院事件日期与入院日期 ${stay.admittedOn} 不一致`,
        });
    }
    if (event.kind === 'discharge' || event.kind === 'death') {
        if (stay.dischargedOn === null) {
            issues.push({
                level: 'warning',
                field: `${prefix}.kind`,
                message: `录入了${label}事件，但住院信息尚未填写出院日期`,
            });
        } else if (event.date !== stay.dischargedOn) {
            issues.push({
                level: 'warning',
                field: `${prefix}.kind`,
                message: `${label}事件日期与出院日期 ${stay.dischargedOn} 不一致`,
            });
        }
    }
    return issues;
}

const bloodPressurePattern = /^\d{2,3}\/\d{2,3}$/;

function validateSummary(summary: DailySummary, date: string): EntryIssue[] {
    const issues: EntryIssue[] = [];
    if (summary.date !== date) {
        issues.push({ level: 'error', field: 'summary', message: '日记录日期与录入日期不一致' });
    }
    const pressure = (value: string | null, field: string, label: string) => {
        maxLength(issues, value, textLimits.bloodPressure, field, label);
        if (value !== null && !bloodPressurePattern.test(value)) {
            issues.push({
                level: 'warning',
                field,
                message: `${label}“${value}”不是“收缩压/舒张压”格式，将按原文字显示`,
            });
        }
    };
    pressure(summary.morningBloodPressure, 'summary.morningBloodPressure', '上午血压');
    pressure(summary.afternoonBloodPressure, 'summary.afternoonBloodPressure', '下午血压');
    maxLength(issues, summary.stool, textLimits.stool, 'summary.stool', '大便');
    maxLength(issues, summary.urineNote, textLimits.urineNote, 'summary.urineNote', '尿量备注');
    maxLength(
        issues,
        summary.oxygenSaturation,
        textLimits.oxygenSaturation,
        'summary.oxygenSaturation',
        '血氧饱和度'
    );
    numberIssues(issues, summary.urinationCount, entryLimits.count, 'summary.urinationCount', '小便次数');
    numberIssues(issues, summary.urineMl, entryLimits.millilitres, 'summary.urineMl', '尿量');
    numberIssues(issues, summary.intakeMl, entryLimits.millilitres, 'summary.intakeMl', '总入量');
    numberIssues(issues, summary.outputMl, entryLimits.millilitres, 'summary.outputMl', '总出量');
    numberIssues(issues, summary.weightKg, entryLimits.weightKg, 'summary.weightKg', '体重');
    numberIssues(issues, summary.heightCm, entryLimits.heightCm, 'summary.heightCm', '身高');
    return issues;
}

/** @description 只保留 error 级问题 */
export function blockingIssues(issues: EntryIssue[]): EntryIssue[] {
    return issues.filter(issue => issue.level === 'error');
}

/** @description 判断一条日记录是否全部为空 */
export function isEmptySummary(summary: DailySummary): boolean {
    return Object.entries(summary).every(([key, value]) => key === 'date' || value === null);
}

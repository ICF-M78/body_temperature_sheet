import {
    chartHours,
    type ChartHour,
    type DailySummary,
    type HospitalEvent,
    type HospitalEventKind,
    type HospitalStay,
    type Interruption,
    type SlotRecord,
    type TemperatureSheetData,
    type TemperatureSite,
} from '../../../shared/temperature-sheet.ts';
import {
    entryLimits,
    isEmptySummary,
    isValidTime,
    joinDateTime,
    localNow,
    parseNumber,
    validateDayEntry,
    type DayEntry,
    type EntryIssue,
} from '../../../shared/entry-rules.ts';

/** 单个时段表单草稿（全部字段以字符串承载，便于界面输入与校验报错定位） */
export interface SlotDraft {
    hour: ChartHour;
    measuredTime: string;
    temperature: string;
    temperatureSite: TemperatureSite | '';
    pulse: string;
    heartRate: string;
    respiration: string;
    painScore: string;
    coolingTemperature: string;
    coolingTime: string;
    interruption: Interruption | '';
    note: string;
}

/** 住院事件表单草稿 */
export interface EventDraft {
    hour: ChartHour;
    kind: HospitalEventKind;
    occurredTime: string;
}

/** 底部日记录表单草稿 */
export interface SummaryDraft {
    morningBloodPressure: string;
    afternoonBloodPressure: string;
    stool: string;
    urinationCount: string;
    urineMl: string;
    urineNote: string;
    intakeMl: string;
    outputMl: string;
    weightKg: string;
    heightCm: string;
    oxygenSaturation: string;
}

/** 按天录入表单的完整草稿 */
export interface DayEntryDraft {
    slots: SlotDraft[];
    events: EventDraft[];
    summary: SummaryDraft;
}

/** 草稿解析结果，同时包含结构化录入数据与所有分级校验问题 */
export interface ParsedDayEntry {
    entry: DayEntry;
    issues: EntryIssue[];
}

/** @description 将可空数值转为表单输入字符串 */
function toInputText(value: number | string | null): string {
    if (value === null) {
        return '';
    }
    return String(value);
}

/** @description 从 `YYYY-MM-DDTHH:mm:ss` 中提取 `HH:mm` */
function toTimeText(dateTime: string | null): string {
    if (!dateTime || dateTime.length < 16) {
        return '';
    }
    return dateTime.slice(11, 16);
}

/** @description 将空白字符串归一化为 null */
function toNullableText(raw: string): string | null {
    const trimmed = raw.trim();
    return trimmed ? trimmed : null;
}

/** @description 创建空白的底部日记录草稿 */
export function createEmptySummaryDraft(): SummaryDraft {
    return {
        morningBloodPressure: '',
        afternoonBloodPressure: '',
        stool: '',
        urinationCount: '',
        urineMl: '',
        urineNote: '',
        intakeMl: '',
        outputMl: '',
        weightKg: '',
        heightCm: '',
        oxygenSaturation: '',
    };
}

/**
 * @description 从完整体温单数据提取某一天的录入表单草稿。
 *
 * @remarks
 * 始终为 6 个固定显示时段（2/6/10/14/18/22 点）生成对应行，
 * 没有记录的时段以空白草稿填充，便于护士连续录入。
 *
 * @param sheet 当前住院的完整体温单数据
 * @param date 录入日期（`YYYY-MM-DD`）
 * @returns 该日期的按天录入草稿
 */
export function createDayEntryDraft(sheet: TemperatureSheetData, date: string): DayEntryDraft {
    const recordByHour = new Map<ChartHour, SlotRecord>();
    for (const record of sheet.measurements) {
        if (record.date === date) {
            recordByHour.set(record.hour, record);
        }
    }

    const slots: SlotDraft[] = chartHours.map(hour => {
        const record = recordByHour.get(hour);
        if (!record) {
            return {
                hour,
                measuredTime: '',
                temperature: '',
                temperatureSite: '',
                pulse: '',
                heartRate: '',
                respiration: '',
                painScore: '',
                coolingTemperature: '',
                coolingTime: '',
                interruption: '',
                note: '',
            };
        }
        return {
            hour,
            measuredTime: toTimeText(record.measuredAt),
            temperature: toInputText(record.temperature),
            temperatureSite: record.temperatureSite ?? '',
            pulse: toInputText(record.pulse),
            heartRate: toInputText(record.heartRate),
            respiration: toInputText(record.respiration),
            painScore: toInputText(record.painScore),
            coolingTemperature: toInputText(record.cooling?.temperature ?? null),
            coolingTime: toTimeText(record.cooling?.measuredAt ?? null),
            interruption: record.interruption ?? '',
            note: record.note ?? '',
        };
    });

    const events: EventDraft[] = sheet.events
        .filter(event => event.date === date)
        .map(event => ({
            hour: event.hour,
            kind: event.kind,
            occurredTime: toTimeText(event.occurredAt),
        }));

    const summaryRecord = sheet.summaries.find(item => item.date === date);
    const summary: SummaryDraft = summaryRecord
        ? {
              morningBloodPressure: summaryRecord.morningBloodPressure ?? '',
              afternoonBloodPressure: summaryRecord.afternoonBloodPressure ?? '',
              stool: summaryRecord.stool ?? '',
              urinationCount: toInputText(summaryRecord.urinationCount),
              urineMl: toInputText(summaryRecord.urineMl),
              urineNote: summaryRecord.urineNote ?? '',
              intakeMl: toInputText(summaryRecord.intakeMl),
              outputMl: toInputText(summaryRecord.outputMl),
              weightKg: toInputText(summaryRecord.weightKg),
              heightCm: toInputText(summaryRecord.heightCm),
              oxygenSaturation: summaryRecord.oxygenSaturation ?? '',
          }
        : createEmptySummaryDraft();

    return { slots, events, summary };
}

/** @description 判断一个时段草稿是否完全未填写 */
function isBlankSlotDraft(slot: SlotDraft): boolean {
    return (
        !slot.measuredTime.trim() &&
        !slot.temperature.trim() &&
        !slot.temperatureSite &&
        !slot.pulse.trim() &&
        !slot.heartRate.trim() &&
        !slot.respiration.trim() &&
        !slot.painScore.trim() &&
        !slot.coolingTemperature.trim() &&
        !slot.coolingTime.trim() &&
        !slot.interruption &&
        !slot.note.trim()
    );
}

/**
 * @description 将按天录入草稿解析为结构化 `DayEntry` 并执行完整分级校验。
 *
 * @remarks
 * 先检查每个文本输入框的数字格式、小数位与时间格式，收集 parse 阶段的 error，
 * 再调用 `validateDayEntry` 执行住院期、超刻度、时段归属与跨字段校验，合并返回。
 *
 * @param stay 当前住院信息
 * @param date 录入日期（`YYYY-MM-DD`）
 * @param draft 界面表单草稿
 * @param now 当前本地时间，用于未来时间校验，不传时取当前系统时间
 * @returns 结构化录入数据与全部 error/warning 列表
 */
export function parseAndValidateDayDraft(
    stay: HospitalStay,
    date: string,
    draft: DayEntryDraft,
    now: string = localNow()
): ParsedDayEntry {
    const parseIssues: EntryIssue[] = [];
    const measurements: SlotRecord[] = [];

    for (const slot of draft.slots) {
        if (isBlankSlotDraft(slot)) {
            continue;
        }
        const prefix = `slot.${slot.hour}`;
        const label = `${slot.hour} 点`;

        let measuredAt: string | null = null;
        const measuredTimeText = slot.measuredTime.trim();
        if (measuredTimeText) {
            if (isValidTime(measuredTimeText)) {
                measuredAt = joinDateTime(date, measuredTimeText);
            } else {
                parseIssues.push({
                    level: 'error',
                    field: `${prefix}.measuredAt`,
                    message: `${label}实测时间请按 HH:mm 格式填写`,
                });
            }
        }

        const temperatureParsed = parseNumber(
            slot.temperature,
            entryLimits.temperature,
            `${prefix}.temperature`,
            `${label}体温`
        );
        const pulseParsed = parseNumber(
            slot.pulse,
            entryLimits.pulse,
            `${prefix}.pulse`,
            `${label}脉搏`
        );
        const heartRateParsed = parseNumber(
            slot.heartRate,
            entryLimits.heartRate,
            `${prefix}.heartRate`,
            `${label}心率`
        );
        const respirationParsed = parseNumber(
            slot.respiration,
            entryLimits.respiration,
            `${prefix}.respiration`,
            `${label}呼吸`
        );
        const painScoreParsed = parseNumber(
            slot.painScore,
            entryLimits.painScore,
            `${prefix}.painScore`,
            `${label}疼痛评分`
        );

        for (const parsed of [
            temperatureParsed,
            pulseParsed,
            heartRateParsed,
            respirationParsed,
            painScoreParsed,
        ]) {
            if (parsed.issue) {
                parseIssues.push(parsed.issue);
            }
        }

        let cooling: SlotRecord['cooling'] = null;
        const coolingTempText = slot.coolingTemperature.trim();
        const coolingTimeText = slot.coolingTime.trim();
        if (coolingTempText || coolingTimeText) {
            const coolingTempParsed = parseNumber(
                coolingTempText,
                entryLimits.temperature,
                `${prefix}.cooling`,
                `${label}降温复测体温`
            );
            if (!coolingTempText) {
                parseIssues.push({
                    level: 'error',
                    field: `${prefix}.cooling`,
                    message: `${label}填写了复测时间，但未填写降温复测体温`,
                });
            } else if (coolingTempParsed.issue) {
                parseIssues.push(coolingTempParsed.issue);
            }

            let coolingAt: string | null = null;
            if (coolingTimeText) {
                if (isValidTime(coolingTimeText)) {
                    coolingAt = joinDateTime(date, coolingTimeText);
                } else {
                    parseIssues.push({
                        level: 'error',
                        field: `${prefix}.coolingAt`,
                        message: `${label}复测时间请按 HH:mm 格式填写`,
                    });
                }
            }

            if (coolingTempParsed.value !== null) {
                cooling = {
                    temperature: coolingTempParsed.value,
                    measuredAt: coolingAt,
                };
            }
        }

        measurements.push({
            date,
            hour: slot.hour,
            measuredAt,
            temperature: temperatureParsed.value,
            temperatureSite: slot.temperatureSite || null,
            pulse: pulseParsed.value,
            heartRate: heartRateParsed.value,
            respiration: respirationParsed.value,
            painScore: painScoreParsed.value,
            cooling,
            interruption: slot.interruption || null,
            note: toNullableText(slot.note),
        });
    }

    const events: HospitalEvent[] = [];
    draft.events.forEach((item, index) => {
        const timeText = item.occurredTime.trim();
        let occurredAt = '';
        if (isValidTime(timeText)) {
            occurredAt = joinDateTime(date, timeText);
        } else {
            parseIssues.push({
                level: 'error',
                field: `event.${index}.occurredAt`,
                message: `第 ${index + 1} 条事件的发生时间请按 HH:mm 格式填写`,
            });
        }
        events.push({
            date,
            hour: item.hour,
            kind: item.kind,
            occurredAt,
        });
    });

    const urinationParsed = parseNumber(
        draft.summary.urinationCount,
        entryLimits.count,
        'summary.urinationCount',
        '小便次数'
    );
    const urineMlParsed = parseNumber(
        draft.summary.urineMl,
        entryLimits.millilitres,
        'summary.urineMl',
        '尿量'
    );
    const intakeParsed = parseNumber(
        draft.summary.intakeMl,
        entryLimits.millilitres,
        'summary.intakeMl',
        '总入量'
    );
    const outputParsed = parseNumber(
        draft.summary.outputMl,
        entryLimits.millilitres,
        'summary.outputMl',
        '总出量'
    );
    const weightParsed = parseNumber(
        draft.summary.weightKg,
        entryLimits.weightKg,
        'summary.weightKg',
        '体重'
    );
    const heightParsed = parseNumber(
        draft.summary.heightCm,
        entryLimits.heightCm,
        'summary.heightCm',
        '身高'
    );

    for (const parsed of [
        urinationParsed,
        urineMlParsed,
        intakeParsed,
        outputParsed,
        weightParsed,
        heightParsed,
    ]) {
        if (parsed.issue) {
            parseIssues.push(parsed.issue);
        }
    }

    const candidateSummary: DailySummary = {
        date,
        morningBloodPressure: toNullableText(draft.summary.morningBloodPressure),
        afternoonBloodPressure: toNullableText(draft.summary.afternoonBloodPressure),
        stool: toNullableText(draft.summary.stool),
        urinationCount: urinationParsed.value,
        urineMl: urineMlParsed.value,
        urineNote: toNullableText(draft.summary.urineNote),
        intakeMl: intakeParsed.value,
        outputMl: outputParsed.value,
        weightKg: weightParsed.value,
        heightCm: heightParsed.value,
        oxygenSaturation: toNullableText(draft.summary.oxygenSaturation),
    };

    const entry: DayEntry = {
        measurements,
        events,
        summary: isEmptySummary(candidateSummary) ? null : candidateSummary,
    };

    const ruleIssues = validateDayEntry(stay, date, entry, now);
    // 同一个字段在 parse 阶段已经报了格式/范围错时，不再重复叠加空值或时间格式的次生报错。
    const parsedErrorFields = new Set(parseIssues.map(issue => issue.field));
    const filteredRuleIssues = ruleIssues.filter(issue => {
        if (issue.level === 'error' && parsedErrorFields.has(issue.field)) {
            return false;
        }
        return true;
    });

    return {
        entry,
        issues: [...parseIssues, ...filteredRuleIssues],
    };
}

/** @description 计算录入日期落在住院第几页（每页 7 天，从 1 开始） */
export function pageForDate(admittedOn: string, targetDate: string): number {
    const startMs = Date.parse(`${admittedOn}T00:00:00Z`);
    const targetMs = Date.parse(`${targetDate}T00:00:00Z`);
    if (Number.isNaN(startMs) || Number.isNaN(targetMs) || targetMs < startMs) {
        return 1;
    }
    const dayOffset = Math.floor((targetMs - startMs) / 86_400_000);
    return Math.floor(dayOffset / 7) + 1;
}

/** @description 在 `YYYY-MM-DD` 日期上加减天数 */
export function shiftDate(date: string, deltaDays: number): string {
    const parsed = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) {
        return date;
    }
    parsed.setUTCDate(parsed.getUTCDate() + deltaDays);
    return parsed.toISOString().slice(0, 10);
}

import type { DailySummary, SlotRecord, TemperatureSheetData } from '../shared/temperature-sheet.ts';

/** @description 生成一条只填写已测项目的演示记录 */
function slot(date: string, hour: SlotRecord['hour'], fields: Partial<Omit<SlotRecord, 'date' | 'hour'>>): SlotRecord {
    return {
        date, hour, measuredAt: null, temperature: null, temperatureSite: null,
        pulse: null, heartRate: null, respiration: null, painScore: null,
        cooling: null, interruption: null, note: null, ...fields,
    };
}

/** @description 生成一条底栏日记录 */
function summary(date: string, fields: Partial<Omit<DailySummary, 'date'>>): DailySummary {
    return {
        date, morningBloodPressure: null, afternoonBloodPressure: null, stool: null,
        urinationCount: null, urineMl: null, urineNote: null, intakeMl: null,
        outputMl: null, weightKg: null, heightCm: null, oxygenSaturation: null, ...fields,
    };
}

export const demoSheets: TemperatureSheetData[] = [
    {
        stay: {
            admissionNo: 'DEMO-001', patientName: '演示患者甲', sex: '女', age: '42 岁',
            department: '普通外科', bedNo: '06', admittedOn: '2026-11-24', dischargedOn: '2026-12-02',
        },
        measurements: [
            slot('2026-11-24', 10, { temperature: 37, temperatureSite: 'axillary', pulse: 80, heartRate: 80, respiration: 18, painScore: 0 }),
            slot('2026-11-24', 18, { temperature: 37.3, temperatureSite: 'oral', pulse: 86, respiration: 20, painScore: 2 }),
            slot('2026-11-25', 6, { temperature: 38.8, temperatureSite: 'axillary', pulse: 92, heartRate: 104, respiration: 22, painScore: 4,
                measuredAt: '2026-11-25T06:10:00', cooling: { temperature: 38.1, measuredAt: '2026-11-25T06:40:00' } }),
            slot('2026-11-25', 10, { temperature: 38.3, temperatureSite: 'rectal', pulse: 89, heartRate: 101, respiration: 20, painScore: 4 }),
            slot('2026-11-25', 18, { temperature: 37.4, temperatureSite: 'axillary', pulse: 86, heartRate: 86, respiration: 19, painScore: 2 }),
            slot('2026-11-26', 6, { temperature: 37.1, temperatureSite: 'axillary', pulse: 81, respiration: 18 }),
            slot('2026-11-26', 10, { interruption: 'refused' }),
            slot('2026-11-26', 18, { temperature: 37.5, temperatureSite: 'axillary', pulse: 85, respiration: 18, painScore: 3 }),
            slot('2026-11-28', 6, { temperature: 36.8, temperatureSite: 'oral', pulse: 76, respiration: 17, painScore: 1 }),
            slot('2026-11-29', 14, { temperature: 37.1, temperatureSite: 'axillary', pulse: 81, respiration: 18, painScore: 0 }),
            slot('2026-11-30', 22, { temperature: 38.2, temperatureSite: 'axillary', pulse: 88, respiration: 20,
                cooling: { temperature: 37.6, measuredAt: '2026-11-30T22:30:00' } }),
            slot('2026-12-02', 6, { temperature: 36.9, temperatureSite: 'axillary', pulse: 78, respiration: 17, painScore: 0 }),
        ],
        events: [
            { date: '2026-11-24', hour: 10, kind: 'admission', occurredAt: '2026-11-24T10:24:00' },
            { date: '2026-11-26', hour: 14, kind: 'operation', occurredAt: '2026-11-26T14:45:00' },
            { date: '2026-11-30', hour: 18, kind: 'transfer_in', occurredAt: '2026-11-30T19:31:00' },
            { date: '2026-12-02', hour: 10, kind: 'discharge', occurredAt: '2026-12-02T10:15:00' },
        ],
        summaries: [
            summary('2026-11-24', { morningBloodPressure: '118/76', afternoonBloodPressure: '116/75', stool: '0', urinationCount: 4,
                urineMl: 1250, intakeMl: 1600, outputMl: 1350, weightKg: 58.5, heightCm: 162, oxygenSaturation: '98% / 98%' }),
            summary('2026-11-25', { morningBloodPressure: '119/78', stool: '2/E', urineMl: 1200, urineNote: 'C', intakeMl: 1500, outputMl: 1300 }),
            summary('2026-11-28', { stool: '1', urinationCount: 5, oxygenSaturation: '99%' }),
            summary('2026-12-02', { stool: '1', weightKg: 58 }),
        ],
    },
    {
        stay: {
            admissionNo: 'DEMO-002', patientName: '演示患者乙', sex: '男', age: '50 岁',
            department: '普通内科', bedNo: '12', admittedOn: '2026-11-24', dischargedOn: null,
        },
        measurements: [slot('2026-11-24', 10, { temperature: 36.7, temperatureSite: 'axillary', pulse: 73, respiration: 16 })],
        events: [],
        summaries: [],
    },
];

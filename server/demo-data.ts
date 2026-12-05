import {
    chartHours,
    type DailySummary,
    type SlotRecord,
    type TemperatureSheetData,
} from '../shared/temperature-sheet.ts';

/** @description 生成一条只填写已测项目的演示记录 */
function slot(
    date: string,
    hour: SlotRecord['hour'],
    fields: Partial<Omit<SlotRecord, 'date' | 'hour'>>
): SlotRecord {
    return {
        date,
        hour,
        measuredAt: null,
        temperature: null,
        temperatureSite: null,
        pulse: null,
        heartRate: null,
        respiration: null,
        painScore: null,
        cooling: null,
        interruption: null,
        note: null,
        ...fields,
    };
}

/** @description 生成一条底栏日记录 */
function summary(date: string, fields: Partial<Omit<DailySummary, 'date'>>): DailySummary {
    return {
        date,
        morningBloodPressure: null,
        afternoonBloodPressure: null,
        stool: null,
        urinationCount: null,
        urineMl: null,
        urineNote: null,
        intakeMl: null,
        outputMl: null,
        weightKg: null,
        heightCm: null,
        oxygenSaturation: null,
        ...fields,
    };
}

// 固定的两周趋势和日内偏移，覆盖连续填线、差值增减及恢复重合。
const dailyTemperatures = [
    36.7, 37.6, 38.5, 38.1, 37.5, 37.1, 36.9, 37.8, 38.2, 37.4, 37, 36.8, 36.7, 36.6,
];
const dailyPulses = [73, 88, 106, 100, 90, 84, 78, 92, 98, 88, 82, 78, 76, 74];
const dailyDeficits = [0, 8, 20, 16, 10, 4, 0, 12, 18, 8, 0, 0, 0, 0];
const temperatureOffsets = [-0.3, -0.2, 0, 0.3, 0.5, 0.1];
const pulseOffsets = [-4, -2, 0, 4, 6, 2];
const demoDates = dailyTemperatures.map((_, day) =>
    new Date(Date.UTC(2026, 10, 24 + day)).toISOString().slice(0, 10)
);

/** @description 生成固定的连续体征趋势 */
function denseMeasurements(): SlotRecord[] {
    return demoDates.flatMap((date, day) =>
        chartHours.map((hour, time) => {
            const temperature = Number(
                (dailyTemperatures[day] + temperatureOffsets[time]).toFixed(1)
            );
            const pulse = dailyPulses[day] + pulseOffsets[time];
            return slot(date, hour, {
                temperature,
                temperatureSite: 'axillary',
                pulse,
                heartRate: pulse + dailyDeficits[day],
                respiration: 16 + Math.min(8, Math.max(0, Math.round((temperature - 36.7) * 3))),
                painScore: Math.max(
                    0,
                    [0, 2, 5, 4, 3, 2, 1, 3, 4, 2, 1, 0, 0, 0][day] - (time % 2)
                ),
                measuredAt: date + 'T' + String(hour).padStart(2, '0') + ':05:00',
                cooling:
                    temperature >= 38.5 && hour === 18
                        ? {
                              temperature: Number((temperature - 0.6).toFixed(1)),
                              measuredAt: date + 'T18:35:00',
                          }
                        : null,
            });
        })
    );
}

// 保留原稀疏样例的全部测量，第一周继续用于核对缺测和拒测断线。
const sparseMeasurements: SlotRecord[] = [
    slot('2026-11-24', 10, {
        temperature: 37,
        temperatureSite: 'axillary',
        pulse: 80,
        heartRate: 80,
        respiration: 18,
        painScore: 0,
    }),
    slot('2026-11-24', 18, {
        temperature: 37.3,
        temperatureSite: 'oral',
        pulse: 86,
        respiration: 20,
        painScore: 2,
    }),
    slot('2026-11-25', 6, {
        temperature: 38.8,
        temperatureSite: 'axillary',
        pulse: 92,
        heartRate: 104,
        respiration: 22,
        painScore: 4,
        measuredAt: '2026-11-25T06:10:00',
        cooling: { temperature: 38.1, measuredAt: '2026-11-25T06:40:00' },
    }),
    slot('2026-11-25', 10, {
        temperature: 38.3,
        temperatureSite: 'rectal',
        pulse: 89,
        heartRate: 101,
        respiration: 20,
        painScore: 4,
    }),
    slot('2026-11-25', 18, {
        temperature: 37.4,
        temperatureSite: 'axillary',
        pulse: 86,
        heartRate: 86,
        respiration: 19,
        painScore: 2,
    }),
    slot('2026-11-26', 6, {
        temperature: 37.1,
        temperatureSite: 'axillary',
        pulse: 81,
        respiration: 18,
    }),
    slot('2026-11-26', 10, { interruption: 'refused' }),
    slot('2026-11-26', 18, {
        temperature: 37.5,
        temperatureSite: 'axillary',
        pulse: 85,
        respiration: 18,
        painScore: 3,
    }),
    slot('2026-11-28', 6, {
        temperature: 36.8,
        temperatureSite: 'oral',
        pulse: 76,
        respiration: 17,
        painScore: 1,
    }),
    slot('2026-11-29', 14, {
        temperature: 37.1,
        temperatureSite: 'axillary',
        pulse: 81,
        respiration: 18,
        painScore: 0,
    }),
    slot('2026-11-30', 22, {
        temperature: 38.2,
        temperatureSite: 'axillary',
        pulse: 88,
        respiration: 20,
        cooling: { temperature: 37.6, measuredAt: '2026-11-30T22:30:00' },
    }),
    slot('2026-12-02', 6, {
        temperature: 36.9,
        temperatureSite: 'axillary',
        pulse: 78,
        respiration: 17,
        painScore: 0,
    }),
];
const sparseSummaries: DailySummary[] = [
    summary('2026-11-24', {
        morningBloodPressure: '118/76',
        afternoonBloodPressure: '116/75',
        stool: '0',
        urinationCount: 4,
        urineMl: 1250,
        intakeMl: 1600,
        outputMl: 1350,
        weightKg: 58.5,
        heightCm: 162,
        oxygenSaturation: '98% / 98%',
    }),
    summary('2026-11-25', {
        morningBloodPressure: '119/78',
        stool: '2/E',
        urineMl: 1200,
        urineNote: 'C',
        intakeMl: 1500,
        outputMl: 1300,
    }),
    summary('2026-11-28', { stool: '1', urinationCount: 5, oxygenSaturation: '99%' }),
    summary('2026-12-02', { stool: '1', weightKg: 58 }),
];

/**
 * @description 将稀疏记录、连续趋势与边界场景合并为唯一时段的综合样例
 * @remarks 第一周保留稀疏记录，第二周保留连续趋势并加入边界；第三周整页留空，末页仅保留孤立降温点。
 * @returns 按日期和时段排序的固定测量记录
 */
function comprehensiveMeasurements(): SlotRecord[] {
    const records = new Map<string, SlotRecord>();
    const denseSecondWeek = denseMeasurements().filter(record => record.date >= '2026-12-01');
    const boundaries = [
        // 正差、负差、正差形成两次交叉，检查斜线按交点裁剪。
        slot('2026-12-02', 10, {
            temperature: 37,
            temperatureSite: 'oral',
            pulse: 90,
            heartRate: 110,
            respiration: 18,
            painScore: 0,
        }),
        slot('2026-12-02', 14, {
            temperature: 37.2,
            temperatureSite: 'rectal',
            pulse: 100,
            heartRate: 80,
            respiration: 18,
            painScore: 2,
        }),
        slot('2026-12-02', 18, {
            temperature: 37.4,
            temperatureSite: null,
            pulse: 90,
            heartRate: 110,
            respiration: 18,
            painScore: 4,
            note: '测温部位未注明；这是用于核对长备注截断及完整提示的人工文本',
        }),
        // 等于刻度边界仍应正常落点；0 次呼吸也保留为实测值。
        slot('2026-12-03', 2, {
            temperature: 34,
            temperatureSite: 'axillary',
            pulse: 20,
            heartRate: 20,
            respiration: 0,
            painScore: 0,
        }),
        slot('2026-12-03', 6, {
            temperature: 42,
            temperatureSite: 'axillary',
            pulse: 180,
            heartRate: 180,
            respiration: 30,
            painScore: 10,
        }),
        slot('2026-12-03', 10, {
            temperature: null,
            pulse: 80,
            heartRate: null,
            respiration: 18,
            painScore: null,
        }),
        slot('2026-12-03', 14, { interruption: 'away', note: '外出检查' }),
        slot('2026-12-04', 2, {
            temperature: 33.8,
            temperatureSite: 'axillary',
            pulse: 18,
            heartRate: 19,
            painScore: 0,
        }),
        slot('2026-12-04', 6, {
            temperature: 42.2,
            temperatureSite: 'axillary',
            pulse: 184,
            heartRate: 190,
            painScore: 10,
        }),
        slot('2026-12-04', 10, { interruption: 'unmeasurable', painScore: 0 }),
        // 无常规体温、越界复测、有中断状态时，复测不应绘制。
        slot('2026-12-05', 2, { pulse: 78, cooling: { temperature: 37, measuredAt: null } }),
        slot('2026-12-05', 6, {
            temperature: 38,
            temperatureSite: 'axillary',
            cooling: { temperature: 33.8, measuredAt: null },
        }),
        slot('2026-12-05', 10, {
            temperature: 38,
            temperatureSite: 'axillary',
            interruption: 'refused',
            cooling: { temperature: 37, measuredAt: null },
        }),
        // 整个第三周没有测量、事件和日记录；末页只有一个常规体温及其复测。
        slot('2026-12-15', 6, {
            temperature: 38.6,
            temperatureSite: 'axillary',
            pulse: 96,
            heartRate: 96,
            respiration: 20,
            painScore: 0,
            measuredAt: '2026-12-15T06:00:00',
            cooling: { temperature: 37.8, measuredAt: '2026-12-15T06:30:00' },
        }),
    ];
    // 后面的特定场景替换同格趋势，避免把合并变成同格重复记录。
    for (const record of [...denseSecondWeek, ...sparseMeasurements, ...boundaries]) {
        records.set(`${record.date}/${record.hour}`, record);
    }
    return [...records.values()].sort(
        (left, right) => left.date.localeCompare(right.date) || left.hour - right.hour
    );
}

/** @description 合并原样例的底栏数据并补充零值、符号和长文字场景 */
function comprehensiveSummaries(): DailySummary[] {
    const records = new Map(
        demoDates.map((date, day) => [
            date,
            summary(date, {
                morningBloodPressure: day % 2 === 0 ? '118/76' : '120/78',
                afternoonBloodPressure: '116/74',
                stool: String(day % 3),
                urinationCount: 4 + (day % 3),
                urineMl: 1200 + (day % 4) * 100,
                intakeMl: 1800,
                outputMl: 1350,
                weightKg: day % 7 === 0 ? 68.5 : null,
                heightCm: day === 0 ? 172 : null,
                oxygenSaturation: '98% / 99%',
            }),
        ])
    );
    for (const record of sparseSummaries) {
        records.set(record.date, record);
    }
    records.delete('2026-11-27');
    records.set(
        '2026-12-06',
        summary('2026-12-06', {
            morningBloodPressure: '120/80（人工长文字，用于检查截断和提示）',
            stool: '※',
            urinationCount: 0,
            urineMl: 0,
            urineNote: '※',
            intakeMl: 0,
            outputMl: 0,
            oxygenSaturation: '98% / 99%',
        })
    );
    return [...records.values()].sort((left, right) => left.date.localeCompare(right.date));
}

export const demoSheets: TemperatureSheetData[] = [
    {
        stay: {
            admissionNo: 'DEMO-001',
            patientName: '综合演示患者',
            sex: '女',
            age: '42 岁',
            department: '普通外科',
            bedNo: '06',
            admittedOn: '2026-11-24',
            dischargedOn: '2026-12-15',
        },
        measurements: comprehensiveMeasurements(),
        events: [
            { date: '2026-11-24', hour: 10, kind: 'admission', occurredAt: '2026-11-24T10:24:00' },
            { date: '2026-11-26', hour: 14, kind: 'operation', occurredAt: '2026-11-26T14:45:00' },
            {
                date: '2026-11-30',
                hour: 14,
                kind: 'transfer_out',
                occurredAt: '2026-11-30T14:20:00',
            },
            {
                date: '2026-11-30',
                hour: 18,
                kind: 'transfer_in',
                occurredAt: '2026-11-30T19:31:00',
            },
            { date: '2026-12-01', hour: 2, kind: 'operation', occurredAt: '2026-12-01T00:05:00' },
            { date: '2026-12-01', hour: 2, kind: 'delivery', occurredAt: '2026-12-01T00:25:00' },
            { date: '2026-12-15', hour: 10, kind: 'discharge', occurredAt: '2026-12-15T10:15:00' },
        ],
        summaries: comprehensiveSummaries(),
    },
    {
        stay: {
            admissionNo: 'DEMO-003',
            patientName: '演示患者丙',
            sex: '女',
            age: '29 岁',
            department: '产科',
            bedNo: '18',
            admittedOn: '2026-11-28',
            dischargedOn: '2026-12-06',
        },
        measurements: [
            slot('2026-11-28', 10, {
                temperature: 37,
                temperatureSite: 'axillary',
                pulse: 80,
                heartRate: 80,
                respiration: 18,
                painScore: 0,
            }),
            slot('2026-11-28', 14, {
                temperature: 37.8,
                temperatureSite: 'oral',
                pulse: 94,
                heartRate: 108,
                respiration: 22,
                painScore: 7,
            }),
            slot('2026-11-28', 18, {
                temperature: 38.6,
                temperatureSite: 'axillary',
                pulse: 102,
                heartRate: 122,
                respiration: 24,
                painScore: 5,
                cooling: { temperature: 37.9, measuredAt: '2026-11-28T18:40:00' },
            }),
            slot('2026-11-28', 22, {
                temperature: 37.6,
                temperatureSite: 'rectal',
                pulse: 92,
                heartRate: 98,
                respiration: 20,
                painScore: 3,
            }),
            slot('2026-11-29', 6, { interruption: 'refused', note: '演示拒测断线' }),
            slot('2026-11-29', 10, {
                temperature: 37.2,
                temperatureSite: 'axillary',
                pulse: 84,
                heartRate: 84,
                respiration: 18,
                painScore: 2,
            }),
            slot('2026-11-29', 14, {
                temperature: 37.4,
                pulse: 88,
                heartRate: 96,
                respiration: 19,
                painScore: 1,
                note: '测量部位未注明',
            }),
            slot('2026-11-30', 6, { interruption: 'away', note: '演示离院断线' }),
            slot('2026-11-30', 18, {
                temperature: 36.9,
                temperatureSite: 'axillary',
                pulse: 78,
                heartRate: 78,
                painScore: 0,
            }),
            slot('2026-12-01', 6, { interruption: 'unmeasurable', painScore: 0 }),
            slot('2026-12-01', 14, {
                temperature: 33.8,
                temperatureSite: 'axillary',
                pulse: 68,
                heartRate: 68,
                respiration: 16,
                note: '下界测试',
            }),
            slot('2026-12-01', 18, {
                temperature: 36.8,
                temperatureSite: 'axillary',
                pulse: 76,
                heartRate: 76,
                respiration: 16,
            }),
            slot('2026-12-02', 6, {
                temperature: 42.2,
                temperatureSite: 'axillary',
                pulse: 184,
                heartRate: 190,
                respiration: 30,
                painScore: 10,
                note: '上界测试',
            }),
            slot('2026-12-02', 14, {
                temperature: 37.5,
                temperatureSite: 'axillary',
                pulse: 88,
                heartRate: 102,
                respiration: 20,
                painScore: 4,
            }),
            slot('2026-12-03', 10, {
                temperature: 37.2,
                temperatureSite: 'oral',
                pulse: 84,
                heartRate: 90,
                respiration: 18,
                painScore: 2,
            }),
            slot('2026-12-04', 22, {
                temperature: 38.5,
                temperatureSite: 'axillary',
                pulse: 98,
                heartRate: 114,
                respiration: 22,
                painScore: 3,
                cooling: { temperature: 37.8, measuredAt: '2026-12-04T22:35:00' },
            }),
            slot('2026-12-06', 6, {
                temperature: 36.7,
                temperatureSite: 'axillary',
                pulse: 74,
                heartRate: 74,
                respiration: 16,
                painScore: 0,
            }),
        ],
        events: [
            { date: '2026-11-28', hour: 10, kind: 'admission', occurredAt: '2026-11-28T10:08:00' },
            { date: '2026-11-28', hour: 14, kind: 'operation', occurredAt: '2026-11-28T14:10:00' },
            { date: '2026-11-28', hour: 14, kind: 'delivery', occurredAt: '2026-11-28T14:26:00' },
            { date: '2026-12-04', hour: 18, kind: 'operation', occurredAt: '2026-12-04T18:20:00' },
            { date: '2026-12-06', hour: 10, kind: 'discharge', occurredAt: '2026-12-06T10:30:00' },
        ],
        summaries: [
            summary('2026-11-28', {
                morningBloodPressure: '118/76',
                stool: '0',
                urinationCount: 0,
                urineMl: 900,
                intakeMl: 1800,
                outputMl: 1050,
                weightKg: 62,
                heightCm: 160,
                oxygenSaturation: '98%',
            }),
            summary('2026-11-29', {
                afternoonBloodPressure: '116/74',
                stool: '2/E',
                urineMl: 1400,
                urineNote: 'C',
                intakeMl: 2200,
                outputMl: 1550,
            }),
            summary('2026-12-02', {
                stool: '1',
                urinationCount: 5,
                urineMl: 1300,
                intakeMl: 2000,
                outputMl: 1400,
                oxygenSaturation: '97% / 99%',
            }),
            summary('2026-12-06', {
                morningBloodPressure: '112/72',
                stool: '1',
                urinationCount: 6,
                weightKg: 59.5,
                oxygenSaturation: '99%',
            }),
        ],
    },
];

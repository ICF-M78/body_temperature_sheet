import assert from 'node:assert/strict';
import test from 'node:test';
import { demoSheets } from '../server/demo-data.ts';
import {
    chartHours,
    type TemperatureSheetData,
    type HospitalEventKind,
} from '../shared/temperature-sheet.ts';
import {
    countChartPages,
    makeChartWeek,
    seriesSegments,
} from '../src/components/temperature-sheet/chart-model.ts';

const comprehensive = demoSheets.find(sheet => sheet.stay.admissionNo === 'DEMO-001')!;

test('综合样例替代旧002，所有样例的时段和日记录唯一且位于住院期间', () => {
    assert.deepEqual(
        demoSheets.map(sheet => sheet.stay.admissionNo),
        ['DEMO-001', 'DEMO-003']
    );
    for (const sheet of demoSheets) {
        assert.equal(
            new Set(sheet.measurements.map(row => `${row.date}/${row.hour}`)).size,
            sheet.measurements.length
        );
        assert.equal(new Set(sheet.summaries.map(row => row.date)).size, sheet.summaries.length);
        for (const row of [...sheet.measurements, ...sheet.events, ...sheet.summaries]) {
            assert.ok(row.date >= sheet.stay.admittedOn && row.date <= sheet.stay.dischargedOn!);
        }
        assert.ok(sheet.measurements.every(row => chartHours.includes(row.hour)));
    }
});

test('综合样例保留三种测温部位、未注明部位及全部中断状态', () => {
    const records = comprehensive.measurements;
    for (const site of ['axillary', 'oral', 'rectal', null]) {
        assert.ok(records.some(row => row.temperature !== null && row.temperatureSite === site));
    }
    for (const state of ['refused', 'away', 'unmeasurable']) {
        assert.ok(records.some(row => row.interruption === state));
    }
    assert.ok(records.some(row => row.temperature === 37 && row.pulse === 80));
    assert.ok(records.some(row => row.respiration === 0));
    assert.ok(records.some(row => row.painScore === 0));
    assert.ok(records.some(row => row.painScore === null));
    assert.ok(records.some(row => row.note && row.note.length > 4));
});

test('综合样例覆盖刻度内边界和上下越界，以及心率脉搏交叉', () => {
    const records = comprehensive.measurements;
    for (const [series, min, max] of [
        ['temperature', 34, 42],
        ['pulse', 20, 180],
        ['heartRate', 20, 180],
        ['painScore', 0, 10],
    ] as const) {
        assert.ok(records.some(row => row[series] === min));
        assert.ok(records.some(row => row[series] === max));
        if (series !== 'painScore') {
            assert.ok(records.some(row => row[series] !== null && row[series]! < min));
            assert.ok(records.some(row => row[series] !== null && row[series]! > max));
        }
    }
    const crossing = records.filter(
        row => row.date === '2026-12-02' && [10, 14, 18].includes(row.hour)
    );
    assert.deepEqual(
        crossing.map(row => Math.sign(row.heartRate! - row.pulse!)),
        [1, -1, 1]
    );
});

test('页末及孤立体温复测均有样例，同时覆盖不可绘制的复测', () => {
    const first = makeChartWeek(comprehensive, 1);
    assert.equal(first[6].slots[5].record?.cooling?.temperature, 37.6);
    const last = makeChartWeek(comprehensive, 4);
    assert.equal(seriesSegments(last, 'temperature').flat().length, 1);
    assert.equal(last[0].slots[1].record?.cooling?.temperature, 37.8);
    assert.ok(comprehensive.measurements.some(row => row.cooling && row.temperature === null));
    assert.ok(comprehensive.measurements.some(row => row.cooling && row.cooling.temperature < 34));
    assert.ok(comprehensive.measurements.some(row => row.cooling && row.interruption));
});

test('多次手术及分娩跨页计数，空白周不丢失自然日，14天后停止计数', () => {
    const second = makeChartWeek(comprehensive, 2);
    assert.equal(second[0].afterOperation, '5');
    assert.equal(second[1].afterOperation, '1/6');
    assert.equal(second[1].afterDelivery, '1');
    const third = makeChartWeek(comprehensive, 3);
    assert.ok(
        third.every(day =>
            day.slots.every(slot => slot.record === null && slot.events.length === 0)
        )
    );
    assert.equal(third[6].afterDelivery, '13');
    const extended = {
        ...comprehensive,
        stay: { ...comprehensive.stay, dischargedOn: '2026-12-16' },
    };
    const last = makeChartWeek(extended, 4);
    assert.equal(last[0].afterDelivery, '14');
    assert.equal(last[1].afterDelivery, '');
});

test('底栏包含空值、数值零、来源符号、导尿和长文字', () => {
    const summaries = comprehensive.summaries;
    for (const field of ['urinationCount', 'urineMl', 'intakeMl', 'outputMl'] as const) {
        assert.ok(summaries.some(row => row[field] === 0));
        assert.ok(summaries.some(row => row[field] === null));
    }
    assert.ok(summaries.some(row => row.stool === '2/E'));
    assert.ok(summaries.some(row => row.stool === '※'));
    assert.ok(summaries.some(row => row.urineNote === 'C'));
    assert.ok(summaries.some(row => row.morningBloodPressure && !row.afternoonBloodPressure));
    assert.ok(summaries.some(row => (row.morningBloodPressure?.length ?? 0) > 12));
});

test('在院无数据、空表头字段、全部事件类型及午夜显示格均可构建', () => {
    const empty: TemperatureSheetData = {
        stay: {
            admissionNo: 'EMPTY',
            patientName: '无数据测试',
            sex: null,
            age: null,
            department: null,
            bedNo: null,
            admittedOn: '2026-12-01',
            dischargedOn: null,
        },
        measurements: [],
        events: [],
        summaries: [],
    };
    assert.equal(countChartPages(empty), 1);
    assert.ok(
        makeChartWeek(empty, 1)
            .flatMap(day => day.slots)
            .every(slot => slot.record === null)
    );
    const kinds: HospitalEventKind[] = [
        'admission',
        'transfer_in',
        'transfer_out',
        'operation',
        'delivery',
        'discharge',
        'death',
        'return',
    ];
    for (const kind of kinds) {
        const sheet = {
            ...empty,
            events: [
                { kind, date: '2026-12-02', hour: 2 as const, occurredAt: '2026-12-02T00:05:00' },
            ],
        };
        assert.equal(makeChartWeek(sheet, 1)[1].slots[0].events[0].kind, kind);
    }
    const ongoing = {
        ...empty,
        summaries: [{ ...comprehensive.summaries[0], date: '2026-12-09' }],
    };
    assert.equal(countChartPages(ongoing), 2);
});

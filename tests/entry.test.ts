import assert from 'node:assert/strict';
import test from 'node:test';
import { demoSheets } from '../server/demo-data.ts';
import type { HospitalStay } from '../shared/temperature-sheet.ts';
import {
    blockingIssues,
    EntryValidationError,
    suggestSlot,
    validateDayEntry,
    validateStay,
} from '../shared/entry-rules.ts';
import { LocalSheetRepository, type KeyValueStorage } from '../src/data/local-repository.ts';
import {
    createDayEntryDraft,
    pageForDate,
    parseAndValidateDayDraft,
} from '../src/components/temperature-entry/entry-draft.ts';

/** @description 构造测试用的内存键值存储 */
function createMemoryStorage(): KeyValueStorage {
    const store = new Map<string, string>();
    return {
        getItem: key => store.get(key) ?? null,
        setItem: (key, value) => {
            store.set(key, value);
        },
        removeItem: key => {
            store.delete(key);
        },
    };
}

const sampleStay: HospitalStay = {
    admissionNo: 'TEST-001',
    patientName: '测试患者',
    sex: '女',
    age: '36岁',
    department: '呼吸内科',
    bedNo: '12床',
    admittedOn: '2026-12-20',
    dischargedOn: null,
};

test('实测时间按 4 小时窗口自动归属六个显示时段', () => {
    assert.deepEqual(suggestSlot('2026-12-21T00:05:00'), { date: '2026-12-21', hour: 2 });
    assert.deepEqual(suggestSlot('2026-12-21T03:59:00'), { date: '2026-12-21', hour: 2 });
    assert.deepEqual(suggestSlot('2026-12-21T04:00:00'), { date: '2026-12-21', hour: 6 });
    assert.deepEqual(suggestSlot('2026-12-21T15:30:00'), { date: '2026-12-21', hour: 14 });
    assert.deepEqual(suggestSlot('2026-12-21T23:45:00'), { date: '2026-12-21', hour: 22 });
});

test('明显不可能的数值直接拦住，超出图上刻度但可能真实的值给出 warning', () => {
    const now = '2026-12-26T12:00:00';
    const impossibleIssues = validateDayEntry(
        sampleStay,
        '2026-12-21',
        {
            measurements: [
                {
                    date: '2026-12-21',
                    hour: 10,
                    measuredAt: '2026-12-21T10:00:00',
                    temperature: 50,
                    temperatureSite: 'axillary',
                    pulse: null,
                    heartRate: null,
                    respiration: null,
                    painScore: null,
                    cooling: null,
                    interruption: null,
                    note: null,
                },
            ],
            events: [],
            summary: null,
        },
        now
    );
    assert.equal(blockingIssues(impossibleIssues).length, 1);
    assert.match(impossibleIssues[0].message, /超出可录入范围/);

    const overChartIssues = validateDayEntry(
        sampleStay,
        '2026-12-21',
        {
            measurements: [
                {
                    date: '2026-12-21',
                    hour: 10,
                    measuredAt: '2026-12-21T15:00:00',
                    temperature: 43,
                    temperatureSite: 'axillary',
                    pulse: null,
                    heartRate: null,
                    respiration: null,
                    painScore: null,
                    cooling: null,
                    interruption: null,
                    note: null,
                },
            ],
            events: [],
            summary: null,
        },
        now
    );
    assert.equal(blockingIssues(overChartIssues).length, 0);
    assert.ok(overChartIssues.some(issue => issue.level === 'warning' && issue.field === 'slot.10.temperature'));
    assert.ok(overChartIssues.some(issue => issue.level === 'warning' && issue.field === 'slot.10.measuredAt'));
});

test('草稿往返转换与按天校验能区分格式错和警告', () => {
    const baseSheet = {
        stay: sampleStay,
        measurements: [],
        events: [],
        summaries: [],
    };
    const draft = createDayEntryDraft(baseSheet, '2026-12-21');
    assert.equal(draft.slots.length, 6);

    // 10 点填入超刻度体温 42.5（warning）
    draft.slots[2].measuredTime = '10:15';
    draft.slots[2].temperature = '42.5';
    draft.slots[2].temperatureSite = 'oral';
    draft.summary.morningBloodPressure = '120/80';

    const parsed = parseAndValidateDayDraft(sampleStay, '2026-12-21', draft, '2026-12-26T12:00:00');
    assert.equal(blockingIssues(parsed.issues).length, 0);
    assert.equal(parsed.entry.measurements.length, 1);
    assert.equal(parsed.entry.measurements[0].temperature, 42.5);
    assert.equal(parsed.entry.summary?.morningBloodPressure, '120/80');
    assert.ok(parsed.issues.some(issue => issue.level === 'warning'));

    // 填入非数字体温应触发 error 级拦截
    draft.slots[2].temperature = 'abc';
    const invalid = parseAndValidateDayDraft(sampleStay, '2026-12-21', draft, '2026-12-26T12:00:00');
    assert.ok(blockingIssues(invalid.issues).some(issue => issue.field === 'slot.10.temperature'));
    assert.equal(pageForDate('2026-12-20', '2026-12-27'), 2);
});

test('LocalSheetRepository 支持样例初始化、新建住院、按天保存与重置', async () => {
    const repo = new LocalSheetRepository({
        storage: createMemoryStorage(),
        samples: demoSheets,
        now: () => '2026-12-26T12:00:00',
    });

    const initialStays = await repo.listStays();
    assert.equal(initialStays.length, demoSheets.length);

    const created = await repo.createStay(sampleStay);
    assert.equal(created.stay.admissionNo, 'TEST-001');

    // error 级问题（住院期外日期）必须被仓库拦截
    await assert.rejects(
        () =>
            repo.saveDay('TEST-001', '2026-12-19', {
                measurements: [],
                events: [],
                summary: null,
            }),
        EntryValidationError
    );

    const updated = await repo.saveDay('TEST-001', '2026-12-21', {
        measurements: [
            {
                date: '2026-12-21',
                hour: 10,
                measuredAt: '2026-12-21T10:10:00',
                temperature: 37.4,
                temperatureSite: 'axillary',
                pulse: 82,
                heartRate: 82,
                respiration: 18,
                painScore: 1,
                cooling: null,
                interruption: null,
                note: null,
            },
        ],
        events: [
            {
                date: '2026-12-21',
                hour: 10,
                kind: 'operation',
                occurredAt: '2026-12-21T10:30:00',
            },
        ],
        summary: null,
    });
    assert.equal(updated.measurements.length, 1);
    assert.equal(updated.events.length, 1);

    // 调整入院日期导致已有记录落在住院期外时应拒绝更新
    const stayIssues = validateStay({ ...sampleStay, admittedOn: '2026-12-22' }, updated);
    assert.ok(blockingIssues(stayIssues).length > 0);

    repo.resetToSamples();
    assert.equal(await repo.getSheet('TEST-001'), null);
});

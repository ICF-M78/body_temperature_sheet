import assert from 'node:assert/strict';
import test from 'node:test';
import { demoSheets } from '../server/demo-data.ts';
import {
    countChartPages,
    makeChartWeek,
    seriesSegments,
} from '../src/components/temperature-sheet/chart-model.ts';

const firstStay = demoSheets[0];

test('缺测保留空格，跨月时下一页从入院第八天开始', () => {
    assert.equal(countChartPages(firstStay), 4);
    const first = makeChartWeek(firstStay, 1);
    assert.equal(first.flatMap(day => day.slots).length, 42);
    assert.equal(first[0].slots[1].record, null);
    assert.equal(first[0].slots[2].record?.temperature, 37);
    assert.equal(first[6].slots[5].record?.cooling?.temperature, 37.6);
    const second = makeChartWeek(firstStay, 2);
    assert.equal(second[0].date, '2026-12-01');
    assert.equal(second[0].dayInHospital, 8);
    assert.equal(second[0].afterOperation, '5');
    assert.equal(second[1].slots[1].record?.temperature, 36.9);
    assert.equal(second[2].dayInHospital, 10);
    const blank = makeChartWeek(firstStay, 3);
    assert.ok(
        blank.every(day => day.slots.every(slot => slot.record === null) && day.summary === null)
    );
    const last = makeChartWeek(firstStay, 4);
    assert.equal(last[0].date, '2026-12-15');
    assert.equal(last[0].slots[1].record?.cooling?.temperature, 37.8);
    assert.equal(last[1].dayInHospital, null);
});

test('拒测截断体温曲线，已测 0 分仍参与疼痛曲线', () => {
    const week = makeChartWeek(firstStay, 1);
    const temperatures = seriesSegments(week, 'temperature').map(segment =>
        segment.map(point => point.index)
    );
    assert.deepEqual(temperatures, [
        [2, 4, 7, 8, 10, 13],
        [16, 25, 33, 41],
    ]);
    const pain = seriesSegments(week, 'painScore');
    assert.equal(pain[0][0].value, 0);
    assert.equal(pain[0][0].index, 2);
    assert.ok(pain[1].some(point => point.index === 33 && point.value === 0));
});

test('给同一次住院的同一时段传入重复记录时拒绝绘图', () => {
    const duplicate = {
        ...firstStay,
        measurements: [...firstStay.measurements, firstStay.measurements[0]],
    };
    assert.throws(() => makeChartWeek(duplicate, 1), /重复时段 2026-11-24\/10/);
    assert.equal(makeChartWeek(demoSheets[1], 1)[0].slots[2].record?.temperature, 37);
});

test('超出刻度的原始值不作为连线坐标，前后记录分段保留', () => {
    const week = makeChartWeek(firstStay, 1);
    assert.ok(week[0].slots[4].record);
    week[0].slots[4].record = { ...week[0].slots[4].record, temperature: 43 };
    const segments = seriesSegments(week, 'temperature');
    assert.deepEqual(
        segments[0].map(point => point.index),
        [2]
    );
    assert.equal(segments[1][0].index, 7);
});

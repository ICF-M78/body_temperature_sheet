import type { Group } from 'zrender';
import { chartHours } from '../../../shared/temperature-sheet';
import type { DailySummary } from '../../../shared/temperature-sheet';
import { daysPerPage } from './chart-model';
import { line, text } from './draw-tools';

export const chartColors = {
    ink: '#243241',
    grid: '#bfd5e9',
    guide: '#7e9cb6',
    blue: '#1456b8',
    red: '#b52638',
    black: '#151d2a',
};

export const summaryRows = [
    {
        label: '血压 mmHg',
        value: (day: DailySummary) => [
            day.morningBloodPressure ?? '',
            day.afternoonBloodPressure ?? '',
        ],
    },
    { label: '大便次数', value: (day: DailySummary) => day.stool ?? '' },
    {
        label: '小便 次 / ml',
        value: (day: DailySummary) =>
            [
                day.urinationCount === null ? null : `${day.urinationCount} 次`,
                day.urineMl === null ? null : `${day.urineMl} ml`,
                day.urineNote,
            ]
                .filter(value => value !== null)
                .join(' '),
    },
    { label: '入量 ml', value: (day: DailySummary) => day.intakeMl?.toString() ?? '' },
    { label: '出量 ml', value: (day: DailySummary) => day.outputMl?.toString() ?? '' },
    { label: '体重 kg', value: (day: DailySummary) => day.weightKg?.toString() ?? '' },
    { label: '身高 cm', value: (day: DailySummary) => day.heightCm?.toString() ?? '' },
    { label: '血氧饱和度', value: (day: DailySummary) => day.oxygenSaturation ?? '' },
];

/** 以格为单位定义固定版面。体温和脉搏共享 40 个小格。 */
export const chartGrid = {
    labelWidth: 7,
    painTop: 6,
    vitalTop: 11,
    vitalBottom: 51,
    summaryTop: 53,
    colCount: 7 + daysPerPage * chartHours.length,
    rowCount: 53 + summaryRows.length,
};

export interface ChartLayout {
    unit: number;
    width: number;
    height: number;
}

/** @description 换算绘图区域和格宽 */
export function chartLayout(width: number): ChartLayout {
    const unit = (width - 2) / chartGrid.colCount;
    return { width, unit, height: Math.ceil(chartGrid.rowCount * unit + 2) };
}

/** @description 画日期、时段、刻度与底栏的固定网格 */
export function drawBase(chart: Group, { unit }: ChartLayout) {
    const x = (column: number) => 1 + column * unit;
    const y = (row: number) => 1 + row * unit;
    const { labelWidth, colCount, rowCount, vitalTop, vitalBottom, summaryTop } = chartGrid;
    const appendLine = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        stroke: string,
        lineWidth = 1
    ) => {
        chart.add(line({ x: x(x1), y: y(y1) }, { x: x(x2), y: y(y2) }, { stroke, lineWidth }));
    };
    const label = (
        column: number,
        row: number,
        content: string,
        fill = chartColors.ink,
        align: 'left' | 'center' = 'left'
    ) => {
        chart.add(
            text({ x: x(column), y: y(row) }, content, {
                fill,
                fontSize: 12,
                align,
                verticalAlign: 'middle',
            })
        );
    };
    for (let row = 0; row <= rowCount; row++) {
        if (row === vitalBottom + 1) {
            continue;
        }
        const isVitalGrid = row > vitalTop && row < vitalBottom;
        const isMajor = isVitalGrid && (row - vitalTop) % 5 === 0;
        const is37 = row === vitalBottom - (37 - 34) * 5;
        const color = is37
            ? chartColors.red
            : isVitalGrid && !isMajor
              ? chartColors.grid
              : chartColors.guide;
        const start =
            isVitalGrid || (row > chartGrid.painTop && row < vitalTop) || row === 5
                ? labelWidth
                : 0;
        appendLine(start, row, colCount, row, color, is37 ? 1.3 : 1);
    }
    for (let column = 0; column <= colCount; column++) {
        if (column && column < labelWidth) {
            continue;
        }
        const dayBoundary = column >= labelWidth && (column - labelWidth) % chartHours.length === 0;
        const halfDay = column >= labelWidth && (column - labelWidth) % 3 === 0;
        const edge = column === 0 || column === colCount || column === labelWidth;
        const color = edge ? chartColors.guide : dayBoundary ? chartColors.red : chartColors.grid;
        appendLine(
            column,
            edge || dayBoundary ? 0 : halfDay ? 4 : 5,
            column,
            edge || dayBoundary ? rowCount : summaryTop,
            color
        );
    }
    for (const [index, name] of ['日期', '住院天数', '术后天数', '产后天数'].entries()) {
        label(labelWidth / 2, index + 0.5, name, chartColors.ink, 'center');
    }
    label(labelWidth / 2, 5, '时间', chartColors.ink, 'center');
    label(2.75, 7.65, '疼痛', chartColors.ink, 'center');
    label(2.75, 9.15, '评分', chartColors.ink, 'center');
    for (const value of [0, 2, 4, 6, 8, 10]) {
        label(6.35, vitalTop - value / 2, String(value), chartColors.black, 'center');
    }
    label(1.55, 12.2, '脉搏/心率', chartColors.red, 'center');
    label(5, 12.2, '体温', chartColors.blue, 'center');
    for (let step = 0; step <= 8; step++) {
        const row = vitalTop + step * 5 + (step === 0 ? 0.35 : step === 8 ? -0.35 : 0);
        label(1.55, row, String(180 - step * 20), chartColors.red, 'center');
        label(5, row, `${42 - step}℃`, chartColors.blue, 'center');
    }
    label(0.65, 52, '呼吸 次/分');
    for (const [index, dayLabel] of summaryRows.entries()) {
        label(0.65, summaryTop + index + 0.5, dayLabel.label);
    }
    for (let day = 0; day < daysPerPage; day++) {
        const column = labelWidth + day * chartHours.length;
        label(column + 1.5, 4.5, '上午', chartColors.ink, 'center');
        label(column + 4.5, 4.5, '下午', chartColors.ink, 'center');
        // 血压栏一天分上午、下午两半，缺测的一半留空。
        appendLine(column + 3, summaryTop, column + 3, summaryTop + 1, chartColors.grid);
        for (const [index, hour] of chartHours.entries()) {
            label(
                column + index + 0.5,
                5.5,
                String(hour),
                [2, 18, 22].includes(hour) ? chartColors.red : chartColors.ink,
                'center'
            );
        }
    }
}

import type { TemperatureSite } from '../../../../shared/temperature-sheet';
import type { SeriesName } from '../chart-model';
import { chartColors } from '../draw-base';

// 各条体征曲线的名称、颜色与绘制顺序。
export const temperatureSites: Record<TemperatureSite, string> = {
    axillary: '腋温',
    oral: '口温',
    rectal: '肛温',
};
export const seriesNames: Record<SeriesName, string> = {
    temperature: '体温',
    pulse: '脉搏',
    heartRate: '心率',
    painScore: '疼痛评分',
};
export const seriesColors = {
    temperature: chartColors.blue,
    pulse: chartColors.red,
    heartRate: chartColors.red,
    painScore: chartColors.black,
};
export const seriesOrder = ['temperature', 'pulse', 'heartRate', 'painScore'] as const;

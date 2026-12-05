import { Group, Polygon } from 'zrender';
import type { ReadingPoint } from '../chart-model';
import { chartColors } from '../draw-base';
import { line, type Point } from '../draw-tools';
import type { DrawingContext } from './drawing-context';

/**
 * @description 绘制心率高于脉搏时的短绌斜线区域
 * @remarks 只填充两条曲线共有的连续区间；相交时裁剪至正差值一侧，整页共用等距斜线。
 * @param context 当前页绘图上下文
 * @param pulseSegments 脉搏的有效连续段
 * @param heartSegments 心率的有效连续段
 */
export function drawPulseDeficit(
    context: DrawingContext,
    pulseSegments: ReadingPoint[][],
    heartSegments: ReadingPoint[][]
) {
    const { chart, pointOf } = context;
    // 只有心率、脉搏在同一对时段都有连续线段时，才填充两条线之间的区域。
    const pulseEdges = new Set(
        pulseSegments.flatMap(segment =>
            segment.slice(1).map((point, index) => `${segment[index].index}/${point.index}`)
        )
    );
    for (const segment of heartSegments) {
        for (const [index, right] of segment.slice(1).entries()) {
            const left = segment[index];
            if (
                !pulseEdges.has(`${left.index}/${right.index}`) ||
                left.record.pulse === null ||
                right.record.pulse === null
            ) {
                continue;
            }
            const startPulse = left.record.pulse;
            const endPulse = right.record.pulse;
            const leftDeficit = left.value - startPulse;
            const rightDeficit = right.value - endPulse;
            if (leftDeficit <= 0 && rightDeficit <= 0) {
                continue;
            }
            // 两线相交时截取心率高于脉搏的一侧，避免把反向差值也填色。
            const crossing = leftDeficit / (leftDeficit - rightDeficit);
            const start = leftDeficit < 0 ? crossing : 0;
            const end = rightDeficit < 0 ? crossing : 1;
            const interpolate = (a: Point, b: Point, t: number) => [
                a.x + (b.x - a.x) * t,
                a.y + (b.y - a.y) * t,
            ];
            const heartLeft = pointOf(left.index, 'heartRate', left.value);
            const heartRight = pointOf(right.index, 'heartRate', right.value);
            const pulseLeft = pointOf(left.index, 'pulse', startPulse);
            const pulseRight = pointOf(right.index, 'pulse', endPulse);
            const points = [
                interpolate(heartLeft, heartRight, start),
                interpolate(heartLeft, heartRight, end),
                interpolate(pulseLeft, pulseRight, end),
                interpolate(pulseLeft, pulseRight, start),
            ];
            const minX = Math.min(...points.map(point => point[0]));
            const maxX = Math.max(...points.map(point => point[0]));
            const minY = Math.min(...points.map(point => point[1]));
            const maxY = Math.max(...points.map(point => point[1]));
            const hatching = new Group();
            hatching.setClipPath(new Polygon({ shape: { points } }));
            // 全页共用 x + y = 常数的 45° 线族，间距固定，跨线段接缝也能对齐。
            for (
                let diagonal = Math.ceil((minX + minY) / 8) * 8;
                diagonal <= maxX + maxY;
                diagonal += 8
            ) {
                hatching.add(
                    line(
                        { x: minX, y: diagonal - minX },
                        { x: maxX, y: diagonal - maxX },
                        { stroke: chartColors.red, opacity: 0.55, lineWidth: 0.75 },
                        1
                    )
                );
            }
            chart.add(hatching);
        }
    }
}

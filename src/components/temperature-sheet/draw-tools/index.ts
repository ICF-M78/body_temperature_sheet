import { Circle, Group, Line, Text, init, type ZRenderType } from 'zrender';

export interface Point {
    x: number;
    y: number;
}
type LineStyle = NonNullable<ConstructorParameters<typeof Line>[0]>['style'];
type CircleStyle = NonNullable<ConstructorParameters<typeof Circle>[0]>['style'];
type TextStyle = NonNullable<ConstructorParameters<typeof Text>[0]>['style'];

/** @description 初始化独立的 SVG 绘图实例 */
export function initCvs(dom: HTMLElement, width: number, height: number): ZRenderType {
    return init(dom, { renderer: 'svg', width, height });
}

/** @description 在两点之间画线 */
export function line(begin: Point, end: Point, style: LineStyle, z = 0) {
    return new Line({ shape: { x1: begin.x, y1: begin.y, x2: end.x, y2: end.y }, style, z });
}

/** @description 画圆形标记 */
export function circle(center: Point, radius: number, style: CircleStyle, z = 4) {
    return new Circle({ shape: { cx: center.x, cy: center.y, r: radius }, style, z });
}

/** @description 在给定坐标书写文字 */
export function text(pos: Point, content: string, style: TextStyle = {}, z = 2) {
    return new Text({ style: { x: pos.x, y: pos.y, text: content, ...style }, z });
}

/** @description 画叉形标记 */
export function cross(center: Point, stroke: string, size: number) {
    const { x, y } = center;
    const group = new Group();
    const style = { stroke, lineWidth: 1.7 };
    group.add(line({ x: x - size, y: y - size }, { x: x + size, y: y + size }, style, 5));
    group.add(line({ x: x - size, y: y + size }, { x: x + size, y: y - size }, style, 5));
    return group;
}

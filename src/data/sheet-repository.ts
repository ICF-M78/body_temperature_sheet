import type { HospitalStay, TemperatureSheetData } from '../../shared/temperature-sheet.ts';
import type { DayEntry } from '../../shared/entry-rules.ts';

/**
 * 体温单数据源。查询页和录入页只通过这个接口读写数据，不关心数据存在哪里。
 *
 * 当前实现：
 * - `LocalSheetRepository`：浏览器 localStorage，完整支持读写，用于自建接口完成前的录入。
 * - `HttpSheetRepository`：按 docs/接口与绘图规则.md 的 HTTP 契约调用后端。
 *   仓库自带的 Node 服务目前只实现了查询，写入接口需由接入方实现。
 *
 * 所有写入方法在校验不通过时抛出 `EntryValidationError`，其他失败抛出普通 `Error`。
 */
export interface SheetRepository {
    /** 数据源类型，界面据此显示说明。 */
    readonly kind: 'local' | 'http';
    /** 是否支持录入。 */
    readonly writable: boolean;
    listStays(signal?: AbortSignal): Promise<HospitalStay[]>;
    /** 找不到住院号时返回 null。 */
    getSheet(admissionNo: string, signal?: AbortSignal): Promise<TemperatureSheetData | null>;
    createStay(stay: HospitalStay): Promise<TemperatureSheetData>;
    /** 住院号创建后不可修改，`stay.admissionNo` 必须等于 `admissionNo`。 */
    updateStay(admissionNo: string, stay: HospitalStay): Promise<TemperatureSheetData>;
    deleteStay(admissionNo: string): Promise<void>;
    /** 整体替换某一天的常规测量、事件和底部日记录，返回保存后的完整体温单。 */
    saveDay(admissionNo: string, date: string, entry: DayEntry): Promise<TemperatureSheetData>;
}

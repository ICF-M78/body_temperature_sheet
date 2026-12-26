import type {
    HospitalStay,
    SlotRecord,
    TemperatureSheetData,
} from '../../shared/temperature-sheet.ts';
import {
    blockingIssues,
    EntryValidationError,
    localNow,
    validateDayEntry,
    validateStay,
    type DayEntry,
} from '../../shared/entry-rules.ts';
import type { SheetRepository } from './sheet-repository.ts';

/** 与 `window.localStorage` 相同的最小接口，测试时可替换为内存实现。 */
export interface KeyValueStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

interface StoredData {
    version: 1;
    sheets: TemperatureSheetData[];
}

export const localStorageKey = 'bts.sheets.v1';

/** @description 深拷贝，避免调用方修改返回值后影响存储 */
function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function bySlot(left: SlotRecord, right: SlotRecord) {
    return left.date.localeCompare(right.date) || left.hour - right.hour;
}

/**
 * 使用 localStorage 保存全部住院的体温单。
 *
 * - 首次使用时写入演示样例；`resetToSamples()` 可恢复样例。
 * - 每次写入前用 `shared/entry-rules.ts` 校验，只拦截 error 级问题；warning 由界面负责确认。
 * - 写入为整份 JSON 覆盖，单个浏览器、单人使用。多人同时录入需要后端处理并发。
 */
export class LocalSheetRepository implements SheetRepository {
    readonly kind = 'local' as const;
    readonly writable = true;
    private readonly storage: KeyValueStorage;
    private readonly samples: TemperatureSheetData[];
    private readonly now: () => string;

    constructor(options: {
        storage: KeyValueStorage;
        samples?: TemperatureSheetData[];
        now?: () => string;
    }) {
        this.storage = options.storage;
        this.samples = options.samples ?? [];
        this.now = options.now ?? (() => localNow());
    }

    private read(): StoredData {
        const raw = this.storage.getItem(localStorageKey);
        if (raw === null) {
            const seeded: StoredData = { version: 1, sheets: clone(this.samples) };
            this.write(seeded);
            return seeded;
        }
        let parsed: unknown;
        try {
            parsed = JSON.parse(raw);
        } catch {
            throw new Error('浏览器中保存的体温单数据已损坏，可在录入页恢复样例数据');
        }
        const data = parsed as Partial<StoredData> | null;
        if (data?.version !== 1 || !Array.isArray(data.sheets)) {
            throw new Error('浏览器中保存的体温单数据版本不受支持，可在录入页恢复样例数据');
        }
        return data as StoredData;
    }

    private write(data: StoredData) {
        try {
            this.storage.setItem(localStorageKey, JSON.stringify(data));
        } catch {
            throw new Error('浏览器存储空间不足或被禁用，本次修改未保存');
        }
    }

    private find(data: StoredData, admissionNo: string): TemperatureSheetData {
        const sheet = data.sheets.find(item => item.stay.admissionNo === admissionNo);
        if (!sheet) {
            throw new Error(`未找到住院号 ${admissionNo}`);
        }
        return sheet;
    }

    async listStays(): Promise<HospitalStay[]> {
        return this.read()
            .sheets.map(sheet => clone(sheet.stay))
            .sort(
                (left, right) =>
                    right.admittedOn.localeCompare(left.admittedOn) ||
                    left.admissionNo.localeCompare(right.admissionNo)
            );
    }

    async getSheet(admissionNo: string): Promise<TemperatureSheetData | null> {
        const sheet = this.read().sheets.find(item => item.stay.admissionNo === admissionNo);
        return sheet ? clone(sheet) : null;
    }

    async createStay(stay: HospitalStay): Promise<TemperatureSheetData> {
        const data = this.read();
        const issues = blockingIssues(validateStay(stay));
        if (data.sheets.some(sheet => sheet.stay.admissionNo === stay.admissionNo)) {
            issues.push({
                level: 'error',
                field: 'stay.admissionNo',
                message: `住院号 ${stay.admissionNo} 已存在`,
            });
        }
        if (issues.length) {
            throw new EntryValidationError(issues);
        }
        const sheet: TemperatureSheetData = {
            stay: clone(stay),
            measurements: [],
            events: [],
            summaries: [],
        };
        data.sheets.push(sheet);
        this.write(data);
        return clone(sheet);
    }

    async updateStay(admissionNo: string, stay: HospitalStay): Promise<TemperatureSheetData> {
        const data = this.read();
        const sheet = this.find(data, admissionNo);
        if (stay.admissionNo !== admissionNo) {
            throw new EntryValidationError([
                { level: 'error', field: 'stay.admissionNo', message: '住院号创建后不能修改' },
            ]);
        }
        const issues = blockingIssues(validateStay(stay, sheet));
        if (issues.length) {
            throw new EntryValidationError(issues);
        }
        sheet.stay = clone(stay);
        this.write(data);
        return clone(sheet);
    }

    async deleteStay(admissionNo: string): Promise<void> {
        const data = this.read();
        this.find(data, admissionNo);
        data.sheets = data.sheets.filter(sheet => sheet.stay.admissionNo !== admissionNo);
        this.write(data);
    }

    async saveDay(
        admissionNo: string,
        date: string,
        entry: DayEntry
    ): Promise<TemperatureSheetData> {
        const data = this.read();
        const sheet = this.find(data, admissionNo);
        const issues = blockingIssues(validateDayEntry(sheet.stay, date, entry, this.now()));
        if (issues.length) {
            throw new EntryValidationError(issues);
        }
        const copy = clone(entry);
        sheet.measurements = [
            ...sheet.measurements.filter(record => record.date !== date),
            ...copy.measurements,
        ].sort(bySlot);
        // 同格多事件按数组顺序绘制，因此保留录入顺序，只按日期和时段稳定排序。
        sheet.events = [...sheet.events.filter(event => event.date !== date), ...copy.events].sort(
            (left, right) => left.date.localeCompare(right.date) || left.hour - right.hour
        );
        sheet.summaries = [
            ...sheet.summaries.filter(summary => summary.date !== date),
            ...(copy.summary ? [copy.summary] : []),
        ].sort((left, right) => left.date.localeCompare(right.date));
        this.write(data);
        return clone(sheet);
    }

    /** @description 清除浏览器中的全部录入，恢复为演示样例 */
    resetToSamples() {
        this.write({ version: 1, sheets: clone(this.samples) });
    }
}

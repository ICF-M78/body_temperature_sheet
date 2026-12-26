import type { HospitalStay, TemperatureSheetData } from '../../shared/temperature-sheet.ts';
import { EntryValidationError, type DayEntry, type EntryIssue } from '../../shared/entry-rules.ts';
import type { SheetRepository } from './sheet-repository.ts';

/**
 * 按 HTTP 契约访问后端，契约见 docs/接口与绘图规则.md 的“录入 API”。
 *
 * 查询接口 `GET /api/temperature-sheet` 已由仓库自带服务实现；住院列表和写入接口需接入方实现。
 * 后端未实现时，对应请求通常返回 404 或 405，页面会显示接口返回的消息。
 */
export class HttpSheetRepository implements SheetRepository {
    readonly kind = 'http' as const;
    readonly writable: boolean;
    private readonly baseUrl: string;

    /**
     * @param baseUrl API 根路径，以 `/` 结尾，例如 `/bts/api/`
     * @param writable 后端已实现写入接口时设为 true
     */
    constructor(baseUrl: string, writable: boolean) {
        this.baseUrl = baseUrl;
        this.writable = writable;
    }

    private async request<T>(
        method: string,
        path: string,
        body?: unknown,
        signal?: AbortSignal
    ): Promise<T | null> {
        const response = await fetch(`${this.baseUrl}${path}`, {
            method,
            signal,
            headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        if (response.status === 204) {
            return null;
        }
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
            const message =
                typeof payload?.message === 'string' ? payload.message : `接口请求失败（${response.status}）`;
            if (response.status === 422 && Array.isArray(payload?.issues)) {
                const issues = (payload.issues as EntryIssue[]).filter(
                    issue => issue.level === 'error'
                );
                throw new EntryValidationError(
                    issues.length ? issues : [{ level: 'error', field: 'day', message }]
                );
            }
            const error = new Error(message) as Error & { status?: number };
            error.status = response.status;
            throw error;
        }
        return payload as T;
    }

    async listStays(signal?: AbortSignal): Promise<HospitalStay[]> {
        return (await this.request<HospitalStay[]>('GET', 'stays', undefined, signal)) ?? [];
    }

    async getSheet(admissionNo: string, signal?: AbortSignal): Promise<TemperatureSheetData | null> {
        const search = new URLSearchParams({ admissionNo });
        try {
            const result = await this.request<TemperatureSheetData>(
                'GET',
                `temperature-sheet?${search}`,
                undefined,
                signal
            );
            if (
                !result?.stay?.admittedOn ||
                !Array.isArray(result.measurements) ||
                !Array.isArray(result.events) ||
                !Array.isArray(result.summaries)
            ) {
                throw new Error('体温单数据格式不正确');
            }
            return result;
        } catch (error) {
            if ((error as { status?: number }).status === 404) {
                return null;
            }
            throw error;
        }
    }

    async createStay(stay: HospitalStay): Promise<TemperatureSheetData> {
        return (await this.request<TemperatureSheetData>('POST', 'stays', stay))!;
    }

    async updateStay(admissionNo: string, stay: HospitalStay): Promise<TemperatureSheetData> {
        return (await this.request<TemperatureSheetData>(
            'PUT',
            `stays/${encodeURIComponent(admissionNo)}`,
            stay
        ))!;
    }

    async deleteStay(admissionNo: string): Promise<void> {
        await this.request('DELETE', `stays/${encodeURIComponent(admissionNo)}`);
    }

    async saveDay(admissionNo: string, date: string, entry: DayEntry): Promise<TemperatureSheetData> {
        return (await this.request<TemperatureSheetData>(
            'PUT',
            `stays/${encodeURIComponent(admissionNo)}/days/${date}`,
            entry
        ))!;
    }
}

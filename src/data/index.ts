import { demoSheets } from '../../server/demo-data.ts';
import { HttpSheetRepository } from './http-repository.ts';
import { LocalSheetRepository } from './local-repository.ts';
import type { SheetRepository } from './sheet-repository.ts';

/**
 * 根据环境变量选择数据源，整个页面共用一个实例。
 *
 * - `VITE_BTS_DATA_SOURCE=local`：浏览器 localStorage，`pnpm entry` 使用此模式。
 * - 其他值或未设置：HTTP 接口，`pnpm demo`、`pnpm dev` 使用此模式。
 *   `VITE_BTS_HTTP_WRITABLE=true` 表示后端已实现录入 API，录入页才开放保存。
 */
function createRepository(): SheetRepository {
    if (import.meta.env.VITE_BTS_DATA_SOURCE === 'local') {
        return new LocalSheetRepository({ storage: window.localStorage, samples: demoSheets });
    }
    return new HttpSheetRepository(
        `${import.meta.env.BASE_URL}api/`,
        import.meta.env.VITE_BTS_HTTP_WRITABLE === 'true'
    );
}

export const repository = createRepository();

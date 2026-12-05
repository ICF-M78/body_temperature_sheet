import { createServer, type ServerResponse } from 'node:http';
import type { TemperatureSheetData } from '../shared/temperature-sheet.ts';
import { demoSheets } from './demo-data.ts';

const demo = process.argv.includes('--demo');
const port = Number(process.env.BTS_API_PORT ?? 8081);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('BTS_API_PORT 必须是有效的 TCP 端口');
}

/** @description 发送禁止缓存的 JSON 响应 */
function json(response: ServerResponse, status: number, data: unknown) {
    response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
    });
    response.end(JSON.stringify(data));
}

let closeDataSource = async () => {};
let lookup: (admissionNo: string) => Promise<TemperatureSheetData | null>;
if (demo) {
    lookup = async admissionNo =>
        demoSheets.find(sheet => sheet.stay.admissionNo === admissionNo) ?? null;
} else {
    const { connectSqlServer, findSheet } = await import('./sql-server.ts');
    const pool = await connectSqlServer();
    closeDataSource = () => pool.close().then(() => {});
    lookup = admissionNo => findSheet(pool, admissionNo);
}

const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== '/api/temperature-sheet') {
        json(response, 404, { message: '接口不存在' });
        return;
    }
    if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        json(response, 405, { message: '请使用 GET 查询' });
        return;
    }
    const admissionNumbers = url.searchParams.getAll('admissionNo');
    const admissionNo = admissionNumbers[0]?.trim();
    if (admissionNumbers.length !== 1 || !admissionNo || admissionNo.length > 50) {
        json(response, 400, { message: '请输入 1 到 50 个字符的住院号' });
        return;
    }
    try {
        const sheet = await lookup(admissionNo);
        if (!sheet) {
            json(response, 404, { message: '未查询到该住院号的体温单' });
            return;
        }
        json(response, 200, sheet);
    } catch {
        console.error('体温单数据查询失败');
        json(response, 503, { message: '暂时无法查询体温单，请稍后重试' });
    }
});

server.listen(port, '127.0.0.1', () =>
    console.log(`体温单 API 使用${demo ? '演示数据' : ' SQL Server'}，端口 ${port}`)
);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () =>
        server.close(() => {
            void closeDataSource().catch(() => {
                process.exitCode = 1;
            });
        })
    );
}

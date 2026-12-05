/**
 * @description 按住院号查询体温单
 * @remarks 查询失败时保留接口提供的可读消息，断网时由调用方显示通用提示。
 * @param admissionNo 住院号
 * @param signal 用于撤销过时查询的信号
 * @returns 单次住院的体温单
 * @throws 网络错误、接口错误或响应格式不正确时抛出错误
 */
export async function getTemperatureSheet(
    admissionNo: string,
    signal: AbortSignal
): Promise<TemperatureSheetResponse> {
    const search = new URLSearchParams({ admissionNo });
    const response = await fetch(`${import.meta.env.BASE_URL}api/temperature-sheet?${search}`, {
        signal,
    });
    if (!response.ok) {
        const payload = await response.json().catch(() => null);
        const message =
            typeof payload?.message === 'string'
                ? payload.message
                : '暂时无法查询体温单，请稍后重试';
        throw new Error(message);
    }
    const result = await response.json();
    if (
        !result?.stay?.admittedOn ||
        !Array.isArray(result.measurements) ||
        !Array.isArray(result.events) ||
        !Array.isArray(result.summaries)
    ) {
        throw new Error('体温单数据格式不正确');
    }
    return result;
}

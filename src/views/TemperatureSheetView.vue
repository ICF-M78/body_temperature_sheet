<!-- 住院体温单查看与按天录入主视图 -->
<template>
    <main class="workspace" :class="{ 'entry-layout': isEntryMode }">
        <header class="page-header">
            <div class="title-group">
                <h1>住院体温单</h1>
                <p v-if="modeDescription" class="demo-note">{{ modeDescription }}</p>
            </div>

            <div class="header-actions">
                <div v-if="canWrite" class="mode-switch" role="tablist" aria-label="工作模式">
                    <button
                        type="button"
                        role="tab"
                        :aria-selected="!isEntryMode"
                        :class="{ active: !isEntryMode }"
                        @click="viewMode = 'view'"
                    >
                        查看体温单
                    </button>
                    <button
                        type="button"
                        role="tab"
                        :aria-selected="isEntryMode"
                        :class="{ active: isEntryMode }"
                        @click="viewMode = 'entry'"
                    >
                        数据录入
                    </button>
                </div>

                <form class="lookup" @submit.prevent="search()">
                    <label for="admission-no">住院号</label>
                    <select
                        v-if="stays.length"
                        class="stay-select"
                        aria-label="选择已有住院记录"
                        :value="sheet?.stay.admissionNo ?? ''"
                        @change="onSelectStay"
                    >
                        <option value="" disabled>选择住院记录</option>
                        <option
                            v-for="item in stays"
                            :key="item.admissionNo"
                            :value="item.admissionNo"
                        >
                            {{ item.admissionNo }} · {{ item.patientName }}
                        </option>
                    </select>
                    <input
                        id="admission-no"
                        v-model="admissionNo"
                        type="search"
                        maxlength="50"
                        required
                        autocomplete="off"
                        spellcheck="false"
                        placeholder="输入住院号"
                    />
                    <button type="submit" class="primary">查询</button>
                </form>

                <div v-if="canWrite" class="stay-actions">
                    <button type="button" @click="openStayDialog('create')">新建住院</button>
                    <button v-if="sheet" type="button" @click="openStayDialog('edit')">
                        编辑住院
                    </button>
                    <button v-if="isLocalRepo" type="button" @click="restoreSamples">
                        恢复样例
                    </button>
                </div>
            </div>
        </header>

        <section v-if="loading" class="state" role="status">正在查询体温单…</section>
        <section v-else-if="errorMessage" class="state error" role="alert">
            {{ errorMessage }}
        </section>
        <section v-else-if="!sheet" class="state" role="status">
            {{ emptyGuideText }}
        </section>

        <section v-if="sheet" class="content-grid" :class="{ split: isEntryMode }">
            <DayEntryPanel
                v-if="isEntryMode"
                v-model:date="entryDate"
                :sheet="sheet"
                :saving="savingDay"
                :status-notice="entryNotice"
                :external-errors="entryServerErrors"
                @save="saveDay"
            />

            <section class="record" aria-label="住院体温单">
                <nav class="pagination" aria-label="体温单周页">
                    <div class="range" aria-live="polite">{{ rangeLabel }}</div>
                    <div class="pager">
                        <button type="button" :disabled="page <= 1" @click="page--">上一页</button>
                        <span aria-live="polite">{{ page }} / {{ pageCount }}</span>
                        <button type="button" :disabled="page >= pageCount" @click="page++">
                            下一页
                        </button>
                    </div>
                </nav>
                <header class="record-header">
                    <h2 class="form-title">{{ formTitle }}</h2>
                    <dl class="patient">
                        <div class="patient-department">
                            <dt>科别</dt>
                            <dd>{{ sheet.stay.department ?? '—' }}</dd>
                        </div>
                        <div>
                            <dt>姓名</dt>
                            <dd>{{ sheet.stay.patientName }}</dd>
                        </div>
                        <div>
                            <dt>性别</dt>
                            <dd>{{ sheet.stay.sex ?? '—' }}</dd>
                        </div>
                        <div>
                            <dt>年龄</dt>
                            <dd>{{ sheet.stay.age ?? '—' }}</dd>
                        </div>
                        <div>
                            <dt>床号</dt>
                            <dd>{{ sheet.stay.bedNo ?? '—' }}</dd>
                        </div>
                        <div>
                            <dt>入院日期</dt>
                            <dd>{{ admissionDate }}</dd>
                        </div>
                        <div>
                            <dt>住院号</dt>
                            <dd>{{ sheet.stay.admissionNo }}</dd>
                        </div>
                        <div v-if="sheet.stay.dischargedOn">
                            <dt>出院日期</dt>
                            <dd>{{ sheet.stay.dischargedOn }}</dd>
                        </div>
                    </dl>
                </header>
                <BodyTemperatureSheet :days="week" />
            </section>
        </section>

        <StayEditorDialog
            :open="stayDialogOpen"
            :mode="stayDialogMode"
            :initial-stay="sheet?.stay ?? null"
            :saving="savingStay"
            :submit-error="staySubmitError"
            @close="stayDialogOpen = false"
            @save="saveStay"
        />
    </main>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { HospitalStay, TemperatureSheetData } from '../../shared/temperature-sheet.ts';
import {
    EntryValidationError,
    lastEntryDate,
    localNow,
    type DayEntry,
    type EntryIssue,
} from '../../shared/entry-rules.ts';
import { repository } from '@/data/index.ts';
import { LocalSheetRepository } from '@/data/local-repository.ts';
import BodyTemperatureSheet from '@/components/temperature-sheet/BodyTemperatureSheet.vue';
import { countChartPages, makeChartWeek } from '@/components/temperature-sheet/chart-model';
import DayEntryPanel from '@/components/temperature-entry/DayEntryPanel.vue';
import StayEditorDialog from '@/components/temperature-entry/StayEditorDialog.vue';
import { pageForDate } from '@/components/temperature-entry/entry-draft.ts';

const isDemo = import.meta.env.MODE === 'demo';
const isLocalRepo = repository instanceof LocalSheetRepository;
const canWrite = repository.writable;

const formTitle =
    import.meta.env.VITE_BTS_INSTITUTION_NAME?.trim() ||
    (isDemo || isLocalRepo ? '演示医院' : '住院体温单');

const viewMode = ref<'view' | 'entry'>(isLocalRepo ? 'entry' : 'view');
const isEntryMode = computed(() => canWrite && viewMode.value === 'entry');
const modeDescription = computed(() => {
    if (isLocalRepo) {
        return '本地录入模式 · 数据保存在当前浏览器 localStorage，不经过后端';
    }
    if (isDemo) {
        return '演示数据 · 可查询 DEMO-001 或 DEMO-003';
    }
    return '';
});
const emptyGuideText = computed(() =>
    canWrite
        ? '请选择已有住院记录、输入住院号查询，或点击右上角“新建住院”开始录入。'
        : '输入住院号，查看该次住院的体温单。'
);

const stays = ref<HospitalStay[]>([]);
const admissionNo = ref(isDemo || import.meta.env.DEV ? 'DEMO-001' : '');
const loading = ref(false);
const errorMessage = ref('');
const sheet = shallowRef<TemperatureSheetData | null>(null);
const page = ref(1);
const entryDate = ref(localNow().slice(0, 10));
const savingDay = ref(false);
const entryNotice = ref('');
const entryServerErrors = ref<EntryIssue[]>([]);

const stayDialogOpen = ref(false);
const stayDialogMode = ref<'create' | 'edit'>('create');
const savingStay = ref(false);
const staySubmitError = ref('');

let controller: AbortController | undefined;

const pageCount = computed(() => (sheet.value ? countChartPages(sheet.value) : 0));
const week = computed(() => (sheet.value ? makeChartWeek(sheet.value, page.value) : []));
const admissionDate = computed(() => {
    if (!sheet.value) {
        return '';
    }
    const { stay, events } = sheet.value;
    const admission = events.find(
        event => event.kind === 'admission' && event.occurredAt.slice(0, 10) === stay.admittedOn
    );
    return admission ? admission.occurredAt.slice(0, 19).replace('T', ' ') : stay.admittedOn;
});
const rangeLabel = computed(() => {
    const dates = week.value.filter(day => day.dayInHospital !== null).map(day => day.date);
    return dates.length > 1 ? `${dates[0]} 至 ${dates[dates.length - 1]}` : (dates[0] ?? '');
});

/** @description 根据当前住院信息挑选默认录入日期，并同步跳转到对应周页 */
function alignEntryDateForSheet(targetSheet: TemperatureSheetData, preferredDate?: string) {
    const today = localNow().slice(0, 10);
    const maxAllowed = lastEntryDate(targetSheet.stay, today);
    let nextDate = preferredDate ?? entryDate.value;
    if (!nextDate || nextDate < targetSheet.stay.admittedOn || nextDate > maxAllowed) {
        const latestRecorded = targetSheet.measurements[targetSheet.measurements.length - 1]?.date;
        nextDate = latestRecorded ?? targetSheet.stay.admittedOn;
        if (nextDate > maxAllowed) {
            nextDate = maxAllowed;
        }
        if (nextDate < targetSheet.stay.admittedOn) {
            nextDate = targetSheet.stay.admittedOn;
        }
    }
    entryDate.value = nextDate;
    page.value = pageForDate(targetSheet.stay.admittedOn, nextDate);
}

watch(entryDate, nextDate => {
    if (!sheet.value || !nextDate) {
        return;
    }
    entryNotice.value = '';
    entryServerErrors.value = [];
    page.value = pageForDate(sheet.value.stay.admittedOn, nextDate);
});

/** @description 刷新可写数据源下的住院记录列表 */
async function refreshStays() {
    if (!canWrite) {
        return;
    }
    try {
        stays.value = await repository.listStays();
    } catch {
        // 列表接口未实现时仍可通过手工输入住院号查询。
        stays.value = [];
    }
}

/** @description 查询时撤销上一笔请求，避免过时的响应覆盖当前体温单 */
async function search(targetAdmissionNo?: string) {
    const value = (targetAdmissionNo ?? admissionNo.value).trim();
    admissionNo.value = value;
    controller?.abort();
    sheet.value = null;
    errorMessage.value = '';
    entryNotice.value = '';
    entryServerErrors.value = [];
    if (!value) {
        loading.value = false;
        errorMessage.value = '请输入住院号';
        return;
    }
    const request = new AbortController();
    controller = request;
    loading.value = true;
    try {
        const result = await repository.getSheet(value, request.signal);
        if (request.signal.aborted) {
            return;
        }
        if (!result) {
            errorMessage.value = `未找到住院号 ${value} 的体温单`;
            return;
        }
        // 在显示前检查时段唯一性，避免把冲突记录画成临床数据。
        makeChartWeek(result, 1);
        sheet.value = result;
        if (isEntryMode.value) {
            alignEntryDateForSheet(result);
        } else {
            page.value = 1;
        }
    } catch (error) {
        if (!request.signal.aborted) {
            errorMessage.value =
                error instanceof Error && !(error instanceof TypeError)
                    ? error.message
                    : '暂时无法查询体温单，请稍后重试';
        }
    } finally {
        if (controller === request) {
            loading.value = false;
        }
    }
}

/** @description 从下拉框切换已有住院记录 */
function onSelectStay(event: Event) {
    const selected = (event.target as HTMLSelectElement).value;
    if (!selected) {
        return;
    }
    void search(selected);
}

/** @description 打开新建或编辑住院信息弹窗 */
function openStayDialog(mode: 'create' | 'edit') {
    stayDialogMode.value = mode;
    staySubmitError.value = '';
    stayDialogOpen.value = true;
}

/** @description 保存新建或修改后的住院记录并切换到该记录 */
async function saveStay(stay: HospitalStay) {
    savingStay.value = true;
    staySubmitError.value = '';
    try {
        const saved =
            stayDialogMode.value === 'create'
                ? await repository.createStay(stay)
                : await repository.updateStay(stay.admissionNo, stay);
        await refreshStays();
        admissionNo.value = saved.stay.admissionNo;
        sheet.value = saved;
        alignEntryDateForSheet(saved, saved.stay.admittedOn);
        stayDialogOpen.value = false;
        entryNotice.value =
            stayDialogMode.value === 'create'
                ? `已创建住院记录 ${saved.stay.admissionNo}`
                : `已更新住院信息 ${saved.stay.admissionNo}`;
    } catch (error) {
        staySubmitError.value = error instanceof Error ? error.message : '保存住院信息失败';
    } finally {
        savingStay.value = false;
    }
}

/** @description 保存当天录入内容并立即刷新旁侧体温单 */
async function saveDay(payload: { date: string; entry: DayEntry }) {
    if (!sheet.value) {
        return;
    }
    savingDay.value = true;
    entryNotice.value = '';
    entryServerErrors.value = [];
    try {
        const updated = await repository.saveDay(
            sheet.value.stay.admissionNo,
            payload.date,
            payload.entry
        );
        makeChartWeek(updated, 1);
        sheet.value = updated;
        page.value = pageForDate(updated.stay.admittedOn, payload.date);
        entryNotice.value = `已保存 ${payload.date} 的录入数据，体温单已刷新。`;
    } catch (error) {
        if (error instanceof EntryValidationError) {
            entryServerErrors.value = error.issues;
        } else {
            entryServerErrors.value = [
                {
                    level: 'error',
                    field: 'day',
                    message: error instanceof Error ? error.message : '保存失败，请稍后重试',
                },
            ];
        }
    } finally {
        savingDay.value = false;
    }
}

/** @description 本地模式下重置浏览器存储为默认演示样例 */
async function restoreSamples() {
    if (!(repository instanceof LocalSheetRepository)) {
        return;
    }
    repository.resetToSamples();
    await refreshStays();
    const firstAdmissionNo = stays.value[0]?.admissionNo;
    if (firstAdmissionNo) {
        await search(firstAdmissionNo);
    }
    entryNotice.value = '已恢复本地演示样例数据。';
}

onMounted(async () => {
    await refreshStays();
    if (isLocalRepo && stays.value.length) {
        await search(stays.value[0].admissionNo);
    }
});

onBeforeUnmount(() => controller?.abort());
</script>

<style scoped>
.workspace {
    width: min(100% - 32px, 1190px);
    margin-inline: auto;
    padding: 28px 0 48px;
}
.workspace.entry-layout {
    width: min(100% - 32px, 1760px);
}
.page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 1rem 1.5rem;
    margin-bottom: 20px;
}
.header-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px 14px;
}
.mode-switch {
    display: inline-flex;
    border: 1px solid #aebed0;
    border-radius: 7px;
    overflow: hidden;
    background: #fff;
}
.mode-switch button {
    border: none;
    border-radius: 0;
    padding: 8px 13px;
}
.mode-switch button.active {
    background: #234e7a;
    color: #fff;
}
.stay-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}
h1,
h2,
p {
    margin: 0;
}
h1 {
    font-size: clamp(1.5rem, 2.8vw, 1.95rem);
    letter-spacing: 0.015em;
    font-weight: 730;
}
.demo-note {
    margin-top: 5px;
    color: #4f647a;
    font-size: 0.83rem;
}
.lookup {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    max-width: 100%;
}
.lookup label {
    font-size: 0.86rem;
    font-weight: 650;
    white-space: nowrap;
}
.stay-select {
    padding: 8px 10px;
    border: 1px solid #aebed0;
    border-radius: 6px;
    background: #fff;
    font-size: 0.86rem;
}
input {
    min-width: 0;
    width: min(44vw, 190px);
    padding: 8px 11px;
    background: #fff;
    border: 1px solid #aebed0;
    border-radius: 6px;
}
button {
    padding: 8px 13px;
    cursor: pointer;
    border: 1px solid #aebed0;
    color: #2a4056;
    border-radius: 6px;
    background: #fff;
    white-space: nowrap;
}
button:hover:not(:disabled) {
    background: #eaf2fc;
    border-color: #6d8cae;
}
button:disabled {
    opacity: 0.5;
    cursor: default;
}
button.primary {
    background: #234e7a;
    border-color: #234e7a;
    color: #fff;
}
button.primary:hover:not(:disabled) {
    background: #193d64;
    border-color: #193d64;
}
:is(button, input, select):focus-visible {
    outline: 2px solid #3975b5;
    outline-offset: 2px;
}
.content-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    align-items: start;
}
@media (min-width: 1320px) {
    .content-grid.split {
        grid-template-columns: minmax(520px, 1.05fr) minmax(560px, 1fr);
    }
}
.record,
.state {
    background: #fff;
    border: 1px solid #cdd9e7;
    border-radius: 9px;
}
.record {
    padding: 19px clamp(12px, 2vw, 23px) 20px;
    min-width: 0;
}
.state {
    padding: 25px;
    color: #4f647a;
}
.error {
    color: #9b2434;
}
.record-header {
    color: #202c38;
    padding: 10px 2px 12px;
}
.form-title {
    text-align: center;
    font:
        700 clamp(1.5rem, 2.8vw, 2.15rem) / 1.25 'Songti SC',
        SimSun,
        serif;
}
.patient {
    display: flex;
    flex-wrap: wrap;
    gap: 5px 20px;
    margin: 11px 0 0;
    font-size: 0.88rem;
    font-variant-numeric: tabular-nums;
}
.patient div {
    display: flex;
    align-items: baseline;
}
.patient-department {
    flex-basis: 100%;
}
dt {
    flex-shrink: 0;
}
dt::after {
    content: '：';
}
dd {
    margin: 0;
    overflow-wrap: anywhere;
}
.pagination {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    flex-wrap: wrap;
    padding-bottom: 13px;
    border-bottom: 1px solid #dce5ee;
}
.range {
    font-size: 0.89rem;
    font-weight: 650;
}
.pager {
    display: flex;
    align-items: center;
    gap: 8px;
}
.pager span {
    min-width: 48px;
    text-align: center;
    font-variant-numeric: tabular-nums;
}
</style>

<template>
    <main class="workspace">
        <header class="page-header">
            <div>
                <h1>住院体温单</h1>
                <p v-if="isDemo" class="demo-note">演示数据 · 可查询 DEMO-001 或 DEMO-003</p>
            </div>
            <form class="lookup" @submit.prevent="search">
                <label for="admission-no">住院号</label>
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
                <button type="submit">查询</button>
            </form>
        </header>

        <section v-if="loading" class="state" role="status">正在查询体温单…</section>
        <section v-else-if="errorMessage" class="state error" role="alert">
            {{ errorMessage }}
        </section>
        <section v-else-if="!sheet" class="state" role="status">
            输入住院号，查看该次住院的体温单。
        </section>

        <section v-if="sheet" class="record" aria-label="住院体温单">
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
    </main>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { getTemperatureSheet } from '@/api/temperature-sheet';
import BodyTemperatureSheet from '@/components/temperature-sheet/BodyTemperatureSheet.vue';
import { countChartPages, makeChartWeek } from '@/components/temperature-sheet/chart-model';

const isDemo = import.meta.env.MODE === 'demo';
const formTitle =
    import.meta.env.VITE_BTS_INSTITUTION_NAME?.trim() || (isDemo ? '演示医院' : '住院体温单');
const admissionNo = ref(isDemo || import.meta.env.DEV ? 'DEMO-001' : '');
const loading = ref(false);
const errorMessage = ref('');
const sheet = shallowRef<TemperatureSheetResponse | null>(null);
const page = ref(1);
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

/** @description 查询时撤销上一笔请求，避免过时的响应覆盖当前体温单 */
async function search() {
    const value = admissionNo.value.trim();
    controller?.abort();
    sheet.value = null;
    errorMessage.value = '';
    if (!value) {
        loading.value = false;
        errorMessage.value = '请输入住院号';
        return;
    }
    const request = new AbortController();
    controller = request;
    loading.value = true;
    try {
        const result = await getTemperatureSheet(value, request.signal);
        if (!request.signal.aborted) {
            // 在显示前检查时段唯一性，避免把冲突记录画成临床数据。
            makeChartWeek(result, 1);
            page.value = 1;
            sheet.value = result;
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
onBeforeUnmount(() => controller?.abort());
</script>

<style scoped>
.workspace {
    width: min(100% - 40px, 1190px);
    margin-inline: auto;
    padding: 32px 0 48px;
}
.page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 1rem 2rem;
    margin-bottom: 22px;
}
h1,
h2,
p {
    margin: 0;
}
h1 {
    font-size: clamp(1.55rem, 3vw, 2rem);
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
    gap: 9px;
    max-width: 100%;
}
.lookup label {
    font-size: 0.86rem;
    font-weight: 650;
    white-space: nowrap;
}
input {
    min-width: 0;
    width: min(44vw, 230px);
    padding: 9px 11px;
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
.lookup button {
    background: #234e7a;
    border-color: #234e7a;
    color: #fff;
}
.lookup button:hover {
    background: #193d64;
    border-color: #193d64;
}
:is(button, input):focus-visible {
    outline: 2px solid #3975b5;
    outline-offset: 2px;
}
.record,
.state {
    background: #fff;
    border: 1px solid #cdd9e7;
    border-radius: 9px;
}
.record {
    padding: 19px clamp(12px, 2vw, 23px) 20px;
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
        700 clamp(1.6rem, 3vw, 2.25rem) / 1.25 'Songti SC',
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
    gap: 9px;
    font-size: 0.82rem;
    font-variant-numeric: tabular-nums;
}
.pager button {
    padding: 5px 9px;
}
@media (max-width: 550px) {
    .workspace {
        width: calc(100% - 24px);
        padding-top: 19px;
    }
    .lookup {
        width: 100%;
    }
    .lookup input {
        flex: 1;
    }
}
</style>

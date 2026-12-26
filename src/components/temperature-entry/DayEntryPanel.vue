<!-- 按天录入面板：六时段体征表格、住院事件、底部日记录与异常值校验 -->
<template>
    <section class="entry-panel" aria-label="按天录入">
        <header class="entry-toolbar">
            <div class="date-controls">
                <button type="button" :disabled="!canGoPrev" @click="goOffset(-1)">前一天</button>
                <label class="date-picker">
                    <span>录入日期</span>
                    <input
                        :value="date"
                        type="date"
                        :min="stay.admittedOn"
                        :max="maxDate"
                        @change="onDateChange"
                    />
                </label>
                <button type="button" :disabled="!canGoNext" @click="goOffset(1)">后一天</button>
            </div>
            <div class="save-controls">
                <button type="button" @click="resetDraft">还原当天</button>
                <button type="button" class="primary" :disabled="saving" @click="requestSave">
                    {{ saving ? '正在保存…' : '保存当天' }}
                </button>
            </div>
        </header>

        <p v-if="statusNotice" class="status-notice" role="status">{{ statusNotice }}</p>

        <section v-if="errorIssues.length" class="issue-banner error" role="alert">
            <h3>存在不可保存的异常项（请修正后重试）</h3>
            <ul>
                <li v-for="(issue, index) in errorIssues" :key="`${issue.field}-${index}`">
                    {{ issue.message }}
                </li>
            </ul>
        </section>

        <section class="card-block">
            <div class="block-head">
                <h3>常规体征（六个时段）</h3>
                <span class="hint">填实测时间后会自动对照时段；超刻度值会在保存时要求二次确认</span>
            </div>
            <div class="table-scroll">
                <table class="slot-table">
                    <thead>
                        <tr>
                            <th>时段</th>
                            <th>实测时间</th>
                            <th>体温(℃)</th>
                            <th>部位</th>
                            <th>脉搏</th>
                            <th>心率</th>
                            <th>呼吸</th>
                            <th>疼痛</th>
                            <th>降温复测</th>
                            <th>复测时间</th>
                            <th>中断标记</th>
                            <th>备注</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="slot in draft.slots" :key="slot.hour">
                            <td class="hour-cell">{{ slot.hour }}点</td>
                            <td>
                                <input
                                    v-model="slot.measuredTime"
                                    type="time"
                                    :class="fieldClass(`slot.${slot.hour}.measuredAt`)"
                                />
                                <small v-if="slotMismatchHint(slot)" class="slot-tip">
                                    {{ slotMismatchHint(slot) }}
                                </small>
                            </td>
                            <td>
                                <input
                                    v-model="slot.temperature"
                                    type="text"
                                    inputmode="decimal"
                                    placeholder="36.5"
                                    :class="fieldClass(`slot.${slot.hour}.temperature`)"
                                    @input="onTemperatureInput(slot)"
                                />
                            </td>
                            <td>
                                <select
                                    v-model="slot.temperatureSite"
                                    :class="fieldClass(`slot.${slot.hour}.temperatureSite`)"
                                >
                                    <option value="">未选</option>
                                    <option
                                        v-for="(label, key) in temperatureSiteLabels"
                                        :key="key"
                                        :value="key"
                                    >
                                        {{ label }}
                                    </option>
                                </select>
                            </td>
                            <td>
                                <input
                                    v-model="slot.pulse"
                                    type="text"
                                    inputmode="numeric"
                                    placeholder="78"
                                    :class="fieldClass(`slot.${slot.hour}.pulse`)"
                                />
                            </td>
                            <td>
                                <input
                                    v-model="slot.heartRate"
                                    type="text"
                                    inputmode="numeric"
                                    placeholder="78"
                                    :class="fieldClass(`slot.${slot.hour}.heartRate`)"
                                />
                            </td>
                            <td>
                                <input
                                    v-model="slot.respiration"
                                    type="text"
                                    inputmode="numeric"
                                    placeholder="18"
                                    :class="fieldClass(`slot.${slot.hour}.respiration`)"
                                />
                            </td>
                            <td>
                                <input
                                    v-model="slot.painScore"
                                    type="text"
                                    inputmode="numeric"
                                    placeholder="0-10"
                                    :class="fieldClass(`slot.${slot.hour}.painScore`)"
                                />
                            </td>
                            <td>
                                <input
                                    v-model="slot.coolingTemperature"
                                    type="text"
                                    inputmode="decimal"
                                    placeholder="37.2"
                                    :class="fieldClass(`slot.${slot.hour}.cooling`)"
                                />
                            </td>
                            <td>
                                <input
                                    v-model="slot.coolingTime"
                                    type="time"
                                    :class="fieldClass(`slot.${slot.hour}.coolingAt`)"
                                />
                            </td>
                            <td>
                                <select
                                    v-model="slot.interruption"
                                    :class="fieldClass(`slot.${slot.hour}.interruption`)"
                                >
                                    <option value="">无</option>
                                    <option
                                        v-for="(label, key) in interruptionLabels"
                                        :key="key"
                                        :value="key"
                                    >
                                        {{ label }}
                                    </option>
                                </select>
                            </td>
                            <td>
                                <input
                                    v-model="slot.note"
                                    type="text"
                                    maxlength="100"
                                    placeholder="备注"
                                    class="note-input"
                                />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>

        <section class="sub-grid">
            <section class="card-block">
                <div class="block-head">
                    <h3>住院事件</h3>
                    <button type="button" class="small-btn" @click="addEvent">+ 新增事件</button>
                </div>
                <p v-if="!draft.events.length" class="empty-note">当天暂无特殊事件</p>
                <div v-else class="event-list">
                    <div v-for="(item, index) in draft.events" :key="index" class="event-row">
                        <select v-model="item.kind">
                            <option v-for="(label, key) in eventKindLabels" :key="key" :value="key">
                                {{ label }}
                            </option>
                        </select>
                        <input
                            v-model="item.occurredTime"
                            type="time"
                            :class="fieldClass(`event.${index}.occurredAt`)"
                            @change="onEventTimeChange(item)"
                        />
                        <select v-model="item.hour" :class="fieldClass(`event.${index}.hour`)">
                            <option v-for="hour in chartHours" :key="hour" :value="hour">
                                归 {{ hour }} 点
                            </option>
                        </select>
                        <button type="button" class="danger-btn" @click="removeEvent(index)">
                            删除
                        </button>
                    </div>
                </div>
            </section>

            <section class="card-block">
                <div class="block-head">
                    <h3>底部日记录</h3>
                    <span class="hint">空白项保存时自动忽略</span>
                </div>
                <div class="summary-grid">
                    <label>
                        <span>上午血压</span>
                        <input v-model="draft.summary.morningBloodPressure" placeholder="120/80" />
                    </label>
                    <label>
                        <span>下午血压</span>
                        <input v-model="draft.summary.afternoonBloodPressure" placeholder="122/78" />
                    </label>
                    <label>
                        <span>大便</span>
                        <input v-model="draft.summary.stool" placeholder="例如 1次 / ※" />
                    </label>
                    <label>
                        <span>小便次数</span>
                        <input v-model="draft.summary.urinationCount" inputmode="numeric" />
                    </label>
                    <label>
                        <span>尿量 (ml)</span>
                        <input v-model="draft.summary.urineMl" inputmode="numeric" />
                    </label>
                    <label>
                        <span>尿量备注</span>
                        <input v-model="draft.summary.urineNote" placeholder="例如 导尿" />
                    </label>
                    <label>
                        <span>总入量 (ml)</span>
                        <input v-model="draft.summary.intakeMl" inputmode="numeric" />
                    </label>
                    <label>
                        <span>总出量 (ml)</span>
                        <input v-model="draft.summary.outputMl" inputmode="numeric" />
                    </label>
                    <label>
                        <span>体重 (kg)</span>
                        <input v-model="draft.summary.weightKg" inputmode="decimal" />
                    </label>
                    <label>
                        <span>身高 (cm)</span>
                        <input v-model="draft.summary.heightCm" inputmode="decimal" />
                    </label>
                    <label>
                        <span>血氧饱和度</span>
                        <input v-model="draft.summary.oxygenSaturation" placeholder="例如 98%" />
                    </label>
                </div>
            </section>
        </section>

        <div
            v-if="pendingWarnings.length"
            class="confirm-backdrop"
            role="presentation"
            @click.self="cancelWarningConfirm"
        >
            <section class="confirm-card" role="dialog" aria-modal="true" aria-label="异常数值二次确认">
                <h3>请二次确认以下提示后再保存</h3>
                <p class="confirm-note">以下数值或时段归属超出常规刻度，但临床上可能真实存在：</p>
                <ul class="warning-list">
                    <li v-for="(issue, index) in pendingWarnings" :key="`${issue.field}-${index}`">
                        {{ issue.message }}
                    </li>
                </ul>
                <footer class="confirm-actions">
                    <button type="button" @click="cancelWarningConfirm">返回修改</button>
                    <button type="button" class="primary" :disabled="saving" @click="confirmSave">
                        确认并保存
                    </button>
                </footer>
            </section>
        </div>
    </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
    chartHours,
    type HospitalStay,
    type TemperatureSheetData,
} from '../../../shared/temperature-sheet.ts';
import {
    eventKindLabels,
    interruptionLabels,
    isValidTime,
    joinDateTime,
    lastEntryDate,
    localNow,
    suggestSlot,
    temperatureSiteLabels,
    type DayEntry,
    type EntryIssue,
} from '../../../shared/entry-rules.ts';
import {
    createDayEntryDraft,
    parseAndValidateDayDraft,
    shiftDate,
    type DayEntryDraft,
    type EventDraft,
    type SlotDraft,
} from './entry-draft.ts';

const props = defineProps<{
    sheet: TemperatureSheetData;
    date: string;
    saving: boolean;
    statusNotice: string;
    externalErrors: EntryIssue[];
}>();

const emit = defineEmits<{
    'update:date': [date: string];
    save: [payload: { date: string; entry: DayEntry }];
}>();

const stay = computed<HospitalStay>(() => props.sheet.stay);
const maxDate = computed(() => lastEntryDate(stay.value, localNow().slice(0, 10)));
const canGoPrev = computed(() => props.date > stay.value.admittedOn);
const canGoNext = computed(() => props.date < maxDate.value);

const draft = ref<DayEntryDraft>(createDayEntryDraft(props.sheet, props.date));
const validationIssues = ref<EntryIssue[]>([]);
const pendingEntry = ref<DayEntry | null>(null);
const pendingWarnings = ref<EntryIssue[]>([]);

const allIssues = computed(() => [...validationIssues.value, ...props.externalErrors]);
const errorIssues = computed(() => allIssues.value.filter(issue => issue.level === 'error'));
const errorFields = computed(() => new Set(errorIssues.value.map(issue => issue.field)));

/** @description 切换住院记录或日期时刷新当天表单草稿 */
watch(
    () => [props.sheet, props.date] as const,
    ([nextSheet, nextDate]) => {
        draft.value = createDayEntryDraft(nextSheet, nextDate);
        validationIssues.value = [];
        pendingEntry.value = null;
        pendingWarnings.value = [];
    },
    { immediate: true }
);

/** @description 根据字段是否存在错误返回高亮样式类名 */
function fieldClass(field: string): string {
    return errorFields.value.has(field) ? 'invalid-input' : '';
}

/** @description 计算实测时间与当前行时段不一致时的即时提示 */
function slotMismatchHint(slot: SlotDraft): string {
    const timeText = slot.measuredTime.trim();
    if (!timeText || !isValidTime(timeText)) {
        return '';
    }
    const suggested = suggestSlot(joinDateTime(props.date, timeText));
    if (suggested.hour === slot.hour) {
        return '';
    }
    return `建议归 ${suggested.hour} 点`;
}

/** @description 录入体温时默认补全腋温，清空体温时同步清空部位 */
function onTemperatureInput(slot: SlotDraft) {
    if (slot.temperature.trim() && !slot.temperatureSite) {
        slot.temperatureSite = 'axillary';
        return;
    }
    if (!slot.temperature.trim() && slot.temperatureSite) {
        slot.temperatureSite = '';
    }
}

/** @description 新增一条当天住院事件，默认归入当前时间对应的推荐时段 */
function addEvent() {
    const nowTime = localNow().slice(11, 16);
    const suggested = suggestSlot(joinDateTime(props.date, nowTime));
    draft.value.events.push({
        kind: 'operation',
        occurredTime: nowTime,
        hour: suggested.hour,
    });
}

/** @description 删除指定索引的事件草稿 */
function removeEvent(index: number) {
    draft.value.events.splice(index, 1);
}

/** @description 修改事件时间后自动推荐归属时段（护士仍可手动改选） */
function onEventTimeChange(item: EventDraft) {
    const timeText = item.occurredTime.trim();
    if (!isValidTime(timeText)) {
        return;
    }
    item.hour = suggestSlot(joinDateTime(props.date, timeText)).hour;
}

/** @description 切换前后一天 */
function goOffset(delta: number) {
    const nextDate = shiftDate(props.date, delta);
    if (nextDate < stay.value.admittedOn || nextDate > maxDate.value) {
        return;
    }
    emit('update:date', nextDate);
}

/** @description 响应日期输入框变化 */
function onDateChange(event: Event) {
    const nextDate = (event.target as HTMLInputElement).value;
    if (!nextDate) {
        return;
    }
    emit('update:date', nextDate);
}

/** @description 放弃当前未保存修改，还原为当前日期已存数据 */
function resetDraft() {
    draft.value = createDayEntryDraft(props.sheet, props.date);
    validationIssues.value = [];
    pendingEntry.value = null;
    pendingWarnings.value = [];
}

/** @description 校验当天表单：有 error 直接拦住，有 warning 弹窗二次确认，无问题直接保存 */
function requestSave() {
    const { entry, issues } = parseAndValidateDayDraft(stay.value, props.date, draft.value);
    validationIssues.value = issues;
    const errors = issues.filter(issue => issue.level === 'error');
    if (errors.length) {
        pendingEntry.value = null;
        pendingWarnings.value = [];
        return;
    }
    const warnings = issues.filter(issue => issue.level === 'warning');
    if (warnings.length) {
        pendingEntry.value = entry;
        pendingWarnings.value = warnings;
        return;
    }
    emit('save', { date: props.date, entry });
}

/** @description 取消警告二次确认弹窗 */
function cancelWarningConfirm() {
    pendingEntry.value = null;
    pendingWarnings.value = [];
}

/** @description 护士二次确认 warning 后执行保存 */
function confirmSave() {
    if (!pendingEntry.value) {
        return;
    }
    const confirmedEntry = pendingEntry.value;
    pendingEntry.value = null;
    pendingWarnings.value = [];
    emit('save', { date: props.date, entry: confirmedEntry });
}
</script>

<style scoped>
.entry-panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
}
.entry-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    background: #fff;
    border: 1px solid #cdd9e7;
    border-radius: 9px;
    padding: 12px 16px;
}
.date-controls,
.save-controls {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}
.date-picker {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.86rem;
    font-weight: 600;
    color: #2a4056;
}
.date-picker input {
    padding: 6px 9px;
    border: 1px solid #aebed0;
    border-radius: 6px;
}
button {
    padding: 7px 12px;
    border-radius: 6px;
    border: 1px solid #aebed0;
    background: #fff;
    color: #2a4056;
    cursor: pointer;
    font-size: 0.86rem;
}
button.primary {
    background: #234e7a;
    border-color: #234e7a;
    color: #fff;
}
button.small-btn {
    padding: 5px 10px;
    font-size: 0.82rem;
}
button.danger-btn {
    color: #9b2434;
    border-color: #e4b6bd;
    padding: 5px 9px;
    font-size: 0.82rem;
}
button:disabled {
    opacity: 0.5;
    cursor: default;
}
.status-notice {
    margin: 0;
    padding: 9px 13px;
    background: #eef6ef;
    border: 1px solid #b9d8be;
    border-radius: 7px;
    color: #1f5c2e;
    font-size: 0.86rem;
}
.issue-banner {
    padding: 11px 14px;
    border-radius: 7px;
    font-size: 0.85rem;
}
.issue-banner.error {
    background: #fdf2f3;
    border: 1px solid #eab7be;
    color: #9b2434;
}
.issue-banner h3 {
    margin: 0 0 6px;
    font-size: 0.9rem;
}
.issue-banner ul {
    margin: 0;
    padding-left: 18px;
}
.card-block {
    background: #fff;
    border: 1px solid #cdd9e7;
    border-radius: 9px;
    padding: 13px 15px;
}
.block-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 10px;
}
.block-head h3 {
    margin: 0;
    font-size: 0.96rem;
    color: #202c38;
}
.hint,
.empty-note {
    margin: 0;
    font-size: 0.8rem;
    color: #5c7084;
}
.table-scroll {
    overflow-x: auto;
}
.slot-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.82rem;
}
.slot-table th,
.slot-table td {
    border-bottom: 1px solid #e3ebf3;
    padding: 6px 4px;
    text-align: left;
    vertical-align: top;
    white-space: nowrap;
}
.slot-table th {
    color: #3a5066;
    font-weight: 650;
    background: #f7fafd;
}
.hour-cell {
    font-weight: 700;
    color: #234e7a;
    padding-top: 10px;
}
.slot-table input,
.slot-table select {
    width: 68px;
    padding: 5px 6px;
    border: 1px solid #c3d1e0;
    border-radius: 5px;
    font-size: 0.82rem;
    background: #fff;
}
.slot-table input[type='time'] {
    width: 92px;
}
.slot-table select {
    width: 78px;
}
.slot-table input.note-input {
    width: 112px;
}
.slot-tip {
    display: block;
    margin-top: 2px;
    color: #9e5f00;
    font-size: 0.74rem;
}
.invalid-input {
    border-color: #c83349 !important;
    background: #fff6f7 !important;
}
.sub-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
    gap: 14px;
}
.event-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.event-row {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
}
.event-row select,
.event-row input {
    padding: 6px 8px;
    border: 1px solid #c3d1e0;
    border-radius: 5px;
    font-size: 0.84rem;
}
.summary-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(125px, 1fr));
    gap: 9px 10px;
}
.summary-grid label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.8rem;
    color: #3a5066;
}
.summary-grid input {
    padding: 6px 8px;
    border: 1px solid #c3d1e0;
    border-radius: 5px;
    font-size: 0.84rem;
}
.confirm-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(15, 29, 44, 0.48);
    padding: 16px;
}
.confirm-card {
    width: min(calc(100vw - 32px), 860px);
    background: #fff;
    border: 1px solid #e2c28b;
    border-radius: 10px;
    padding: 20px 24px;
    box-shadow: 0 18px 40px rgba(15, 29, 44, 0.2);
}
.confirm-card h3 {
    margin: 0 0 8px;
    color: #7c4d00;
    font-size: 1.05rem;
}
.confirm-note {
    margin: 0 0 10px;
    font-size: 0.86rem;
    color: #4f647a;
}
.warning-list {
    margin: 0;
    padding: 10px 14px 10px 28px;
    background: #fffaf0;
    border: 1px solid #eed4a3;
    border-radius: 6px;
    color: #7c4d00;
    font-size: 0.86rem;
}
.confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 16px;
}
</style>

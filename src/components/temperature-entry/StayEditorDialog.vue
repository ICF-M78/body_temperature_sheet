<!-- 住院记录新建与编辑弹窗 -->
<template>
    <div v-if="open" class="dialog-backdrop" role="presentation" @click.self="$emit('close')">
        <section class="dialog-card" role="dialog" aria-modal="true" :aria-label="dialogTitle">
            <header class="dialog-header">
                <h2>{{ dialogTitle }}</h2>
                <button type="button" class="close-btn" aria-label="关闭" @click="$emit('close')">
                    ×
                </button>
            </header>

            <form class="stay-form" @submit.prevent="submitForm">
                <div class="field-grid">
                    <label class="field">
                        <span>住院号 <em>*</em></span>
                        <input
                            v-model="form.admissionNo"
                            type="text"
                            maxlength="50"
                            :disabled="mode === 'edit'"
                            placeholder="例如 HOSP-2026-001"
                        />
                    </label>
                    <label class="field">
                        <span>姓名 <em>*</em></span>
                        <input v-model="form.patientName" type="text" maxlength="80" placeholder="患者姓名" />
                    </label>
                    <label class="field">
                        <span>性别</span>
                        <input v-model="form.sex" type="text" maxlength="12" placeholder="男 / 女" />
                    </label>
                    <label class="field">
                        <span>年龄</span>
                        <input v-model="form.age" type="text" maxlength="20" placeholder="例如 42岁" />
                    </label>
                    <label class="field">
                        <span>科别</span>
                        <input v-model="form.department" type="text" maxlength="80" placeholder="例如 普外科" />
                    </label>
                    <label class="field">
                        <span>床号</span>
                        <input v-model="form.bedNo" type="text" maxlength="20" placeholder="例如 18床" />
                    </label>
                    <label class="field">
                        <span>入院日期 <em>*</em></span>
                        <input v-model="form.admittedOn" type="date" />
                    </label>
                    <label class="field">
                        <span>出院日期</span>
                        <input v-model="form.dischargedOn" type="date" />
                    </label>
                </div>

                <ul v-if="errorMessages.length" class="issue-list" role="alert">
                    <li v-for="(message, index) in errorMessages" :key="index">{{ message }}</li>
                </ul>

                <footer class="dialog-actions">
                    <button type="button" @click="$emit('close')">取消</button>
                    <button type="submit" class="primary" :disabled="saving">
                        {{ saving ? '正在保存…' : '保存住院信息' }}
                    </button>
                </footer>
            </form>
        </section>
    </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { HospitalStay } from '../../../shared/temperature-sheet.ts';
import {
    blockingIssues,
    EntryValidationError,
    localNow,
    validateStay,
} from '../../../shared/entry-rules.ts';

const props = defineProps<{
    open: boolean;
    mode: 'create' | 'edit';
    initialStay: HospitalStay | null;
    saving: boolean;
    submitError: string;
}>();

const emit = defineEmits<{
    close: [];
    save: [stay: HospitalStay];
}>();

const form = reactive({
    admissionNo: '',
    patientName: '',
    sex: '',
    age: '',
    department: '',
    bedNo: '',
    admittedOn: '',
    dischargedOn: '',
});

const localErrors = ref<string[]>([]);

const dialogTitle = computed(() => (props.mode === 'create' ? '新建住院记录' : '编辑住院信息'));
const errorMessages = computed(() => {
    if (props.submitError) {
        return [...localErrors.value, props.submitError];
    }
    return localErrors.value;
});

/** @description 弹窗打开时重置表单数据 */
watch(
    () => [props.open, props.initialStay, props.mode] as const,
    ([isOpen]) => {
        if (!isOpen) {
            return;
        }
        localErrors.value = [];
        const stay = props.initialStay;
        if (props.mode === 'edit' && stay) {
            form.admissionNo = stay.admissionNo;
            form.patientName = stay.patientName;
            form.sex = stay.sex ?? '';
            form.age = stay.age ?? '';
            form.department = stay.department ?? '';
            form.bedNo = stay.bedNo ?? '';
            form.admittedOn = stay.admittedOn;
            form.dischargedOn = stay.dischargedOn ?? '';
            return;
        }
        form.admissionNo = '';
        form.patientName = '';
        form.sex = '';
        form.age = '';
        form.department = '';
        form.bedNo = '';
        form.admittedOn = localNow().slice(0, 10);
        form.dischargedOn = '';
    },
    { immediate: true }
);

/** @description 校验并提交住院记录 */
function submitForm() {
    const normalize = (value: string) => {
        const trimmed = value.trim();
        return trimmed ? trimmed : null;
    };
    const stay: HospitalStay = {
        admissionNo: form.admissionNo.trim(),
        patientName: form.patientName.trim(),
        sex: normalize(form.sex),
        age: normalize(form.age),
        department: normalize(form.department),
        bedNo: normalize(form.bedNo),
        admittedOn: form.admittedOn.trim(),
        dischargedOn: normalize(form.dischargedOn),
    };
    const issues = blockingIssues(validateStay(stay));
    if (issues.length) {
        localErrors.value = issues.map(issue => issue.message);
        return;
    }
    localErrors.value = [];
    emit('save', stay);
}

defineExpose({ EntryValidationError });
</script>

<style scoped>
.dialog-backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(15, 29, 44, 0.48);
    padding: 16px;
}
.dialog-card {
    width: min(calc(100vw - 32px), 860px);
    max-height: calc(100vh - 32px);
    overflow-y: auto;
    background: #fff;
    border: 1px solid #cdd9e7;
    border-radius: 10px;
    padding: 20px 24px 22px;
    box-shadow: 0 18px 40px rgba(15, 29, 44, 0.18);
}
.dialog-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 12px;
    border-bottom: 1px solid #dce5ee;
}
.dialog-header h2 {
    margin: 0;
    font-size: 1.15rem;
    color: #202c38;
}
.close-btn {
    border: none;
    background: transparent;
    font-size: 1.4rem;
    line-height: 1;
    color: #4f647a;
    cursor: pointer;
    padding: 4px 8px;
}
.stay-form {
    margin-top: 16px;
}
.field-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 14px 18px;
}
.field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 0.86rem;
    color: #2a4056;
}
.field em {
    color: #b42334;
    font-style: normal;
}
.field input {
    padding: 8px 10px;
    border: 1px solid #aebed0;
    border-radius: 6px;
    background: #fff;
    font-size: 0.9rem;
}
.field input:disabled {
    background: #f2f6fa;
    color: #5c7084;
}
.issue-list {
    margin: 14px 0 0;
    padding: 10px 14px 10px 28px;
    background: #fdf2f3;
    border: 1px solid #eab7be;
    border-radius: 6px;
    color: #9b2434;
    font-size: 0.85rem;
}
.dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 18px;
    padding-top: 14px;
    border-top: 1px solid #dce5ee;
}
.dialog-actions button {
    padding: 8px 15px;
    border-radius: 6px;
    border: 1px solid #aebed0;
    background: #fff;
    color: #2a4056;
    cursor: pointer;
}
.dialog-actions button.primary {
    background: #234e7a;
    border-color: #234e7a;
    color: #fff;
}
.dialog-actions button:disabled {
    opacity: 0.55;
    cursor: default;
}
</style>

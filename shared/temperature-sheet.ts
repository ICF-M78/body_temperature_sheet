/** 普通住院版的显示时段，取值为 24 小时制整点。 */
export const chartHours = [2, 6, 10, 14, 18, 22] as const;
export type ChartHour = (typeof chartHours)[number];
export type TemperatureSite = 'axillary' | 'oral' | 'rectal';
export type Interruption = 'refused' | 'away' | 'unmeasurable';
export type HospitalEventKind =
    | 'admission'
    | 'transfer_in'
    | 'transfer_out'
    | 'operation'
    | 'delivery'
    | 'discharge'
    | 'death'
    | 'return';

export interface HospitalStay {
    admissionNo: string;
    patientName: string;
    sex: string | null;
    age: string | null;
    department: string | null;
    bedNo: string | null;
    admittedOn: string;
    dischargedOn: string | null;
}

export interface CoolingFollowUp {
    temperature: number;
    measuredAt: string | null;
}

export interface SlotRecord {
    date: string;
    hour: ChartHour;
    /** 来源提供的整组实测时间。只知道时段时为空。 */
    measuredAt: string | null;
    temperature: number | null;
    temperatureSite: TemperatureSite | null;
    pulse: number | null;
    heartRate: number | null;
    respiration: number | null;
    painScore: number | null;
    cooling: CoolingFollowUp | null;
    interruption: Interruption | null;
    note: string | null;
}

export interface HospitalEvent {
    date: string;
    hour: ChartHour;
    kind: HospitalEventKind;
    /** 事件实际发生时间，显示日期和时段由来源明确提供。 */
    occurredAt: string;
}

export interface DailySummary {
    date: string;
    morningBloodPressure: string | null;
    afternoonBloodPressure: string | null;
    stool: string | null;
    urinationCount: number | null;
    urineMl: number | null;
    urineNote: string | null;
    intakeMl: number | null;
    outputMl: number | null;
    weightKg: number | null;
    heightCm: number | null;
    oxygenSaturation: string | null;
}

export interface TemperatureSheetData {
    stay: HospitalStay;
    measurements: SlotRecord[];
    events: HospitalEvent[];
    summaries: DailySummary[];
}

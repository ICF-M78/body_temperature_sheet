import sql from 'mssql';
import type {
    DailySummary,
    HospitalEvent,
    HospitalStay,
    SlotRecord,
    TemperatureSheetData,
} from '../shared/temperature-sheet.ts';

interface SlotRow extends Omit<SlotRecord, 'cooling'> {
    coolingTemperature: number | null;
    cooledAt: string | null;
}

/** @description 读取 SQL Server 配置并创建连接池 */
export async function connectSqlServer() {
    const { BTS_SQL_HOST, BTS_SQL_DATABASE, BTS_SQL_USER, BTS_SQL_PASSWORD } = process.env;
    const port = Number(process.env.BTS_SQL_PORT ?? 1433);
    if (!BTS_SQL_HOST || !BTS_SQL_DATABASE || !BTS_SQL_USER || !BTS_SQL_PASSWORD) {
        throw new Error('请配置 BTS_SQL_HOST、BTS_SQL_DATABASE、BTS_SQL_USER 和 BTS_SQL_PASSWORD');
    }
    if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
        throw new Error('BTS_SQL_PORT 必须是有效的 TCP 端口');
    }
    return new sql.ConnectionPool({
        server: BTS_SQL_HOST,
        database: BTS_SQL_DATABASE,
        user: BTS_SQL_USER,
        password: BTS_SQL_PASSWORD,
        port,
        pool: { max: 6, min: 0 },
        options: {
            encrypt: true,
            trustServerCertificate: process.env.BTS_SQL_TRUST_CERTIFICATE === 'true',
        },
    }).connect();
}

/**
 * @description 按住院号查询体温单
 * @remarks 找不到住院号时返回 null。查询只读取该次住院的数据，SQL 错误交由调用方处理。
 * @param pool SQL Server 连接池
 * @param admissionNo 住院号
 * @returns 体温单记录或 null
 * @throws SQL Server 查询失败时抛出驱动错误
 */
export async function findSheet(
    pool: sql.ConnectionPool,
    admissionNo: string
): Promise<TemperatureSheetData | null> {
    const { recordset } = await pool.request().input('admissionNo', sql.NVarChar(50), admissionNo)
        .query<HospitalStay & { id: number }>(`
        SELECT id, admission_no AS admissionNo, patient_name AS patientName, sex, age, department, bed_no AS bedNo,
            CONVERT(char(10), admitted_on, 23) AS admittedOn, CONVERT(char(10), discharged_on, 23) AS dischargedOn
        FROM bts.stays
        WHERE admission_no = @admissionNo
    `);
    if (!recordset.length) {
        return null;
    }
    const { id, ...stay } = recordset[0];
    const request = () => pool.request().input('stayId', sql.Int, id);
    const [measurements, events, summaries] = await Promise.all([
        request().query<SlotRow>(`
            SELECT CONVERT(char(10), s.chart_date, 23) AS date, s.chart_hour AS hour,
                CONVERT(char(19), s.measured_at, 126) AS measuredAt, s.temperature, s.temperature_site AS temperatureSite,
                s.pulse, s.heart_rate AS heartRate, s.respiration, s.pain_score AS painScore, s.interruption, s.note,
                c.temperature AS coolingTemperature, CONVERT(char(19), c.measured_at, 126) AS cooledAt
            FROM bts.slot_records AS s
            LEFT JOIN bts.cooling_follow_ups AS c ON c.slot_record_id = s.id
            WHERE s.stay_id = @stayId
            ORDER BY s.chart_date, s.chart_hour
        `),
        request().query<HospitalEvent>(`
            SELECT CONVERT(char(10), chart_date, 23) AS date, chart_hour AS hour, kind,
                CONVERT(char(19), occurred_at, 126) AS occurredAt
            FROM bts.hospital_events
            WHERE stay_id = @stayId
            ORDER BY chart_date, chart_hour, occurred_at, id
        `),
        request().query<DailySummary>(`
            SELECT CONVERT(char(10), chart_date, 23) AS date,
                morning_blood_pressure AS morningBloodPressure, afternoon_blood_pressure AS afternoonBloodPressure,
                stool, urination_count AS urinationCount, urine_ml AS urineMl, urine_note AS urineNote,
                intake_ml AS intakeMl, output_ml AS outputMl, weight_kg AS weightKg, height_cm AS heightCm,
                oxygen_saturation AS oxygenSaturation
            FROM bts.daily_summaries
            WHERE stay_id = @stayId
            ORDER BY chart_date
        `),
    ]);
    return {
        stay,
        measurements: measurements.recordset.map(({ coolingTemperature, cooledAt, ...slot }) => ({
            ...slot,
            cooling:
                coolingTemperature === null
                    ? null
                    : { temperature: coolingTemperature, measuredAt: cooledAt },
        })),
        events: events.recordset,
        summaries: summaries.recordset,
    };
}

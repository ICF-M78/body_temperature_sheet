import { readFile } from 'node:fs/promises';
import sql from 'mssql';
import { demoSheets } from './demo-data.ts';
import { connectSqlServer } from './sql-server.ts';

type DemoTable =
    | 'stays'
    | 'slot_records'
    | 'cooling_follow_ups'
    | 'hospital_events'
    | 'daily_summaries';
type SeedValues = Record<string, string | number | null>;

/**
 * @description 写入一条人工样例
 * @remarks 表名和列名来自本脚本中的固定定义，样例值均绑定为 SQL 参数。
 * @param transaction 样例初始化事务
 * @param table 样例所属表
 * @param row 需要写入的列和值
 * @param returnId 是否取回数据库生成的标识
 * @returns 新记录的标识，未要求返回时为空
 * @throws 写入失败时抛出驱动错误
 */
async function insert(
    transaction: sql.Transaction,
    table: DemoTable,
    row: SeedValues,
    returnId = false
) {
    const request = transaction.request();
    const columns = Object.keys(row);
    const parameters = columns.map((column, index) => {
        const parameter = `p${index}`;
        request.input(parameter, row[column]);
        return `@${parameter}`;
    });
    const result = await request.query<{ id: number }>(`
        INSERT INTO bts.${table} (${columns.join(', ')}) ${returnId ? 'OUTPUT INSERTED.id' : ''}
        VALUES (${parameters.join(', ')})
    `);
    return result.recordset?.[0]?.id;
}

const pool = await connectSqlServer();
try {
    const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
    await pool.request().batch(schema);
    for (const sheet of demoSheets) {
        const transaction = new sql.Transaction(pool);
        await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
        try {
            const { stay } = sheet;
            const result = await transaction
                .request()
                .input('admissionNo', sql.NVarChar(50), stay.admissionNo)
                .query('SELECT id FROM bts.stays WITH (UPDLOCK) WHERE admission_no = @admissionNo');
            // 重跑时保留已有演示数据，以免覆盖开发实例上的记录。
            if (result.recordset.length === 0) {
                const stayId = await insert(
                    transaction,
                    'stays',
                    {
                        admission_no: stay.admissionNo,
                        patient_name: stay.patientName,
                        sex: stay.sex,
                        age: stay.age,
                        department: stay.department,
                        bed_no: stay.bedNo,
                        admitted_on: stay.admittedOn,
                        discharged_on: stay.dischargedOn,
                    },
                    true
                );
                if (stayId === undefined) {
                    throw new Error('未取得样例住院记录 ID');
                }
                for (const slot of sheet.measurements) {
                    const slotId = await insert(
                        transaction,
                        'slot_records',
                        {
                            stay_id: stayId,
                            chart_date: slot.date,
                            chart_hour: slot.hour,
                            measured_at: slot.measuredAt,
                            temperature: slot.temperature,
                            temperature_site: slot.temperatureSite,
                            pulse: slot.pulse,
                            heart_rate: slot.heartRate,
                            respiration: slot.respiration,
                            pain_score: slot.painScore,
                            interruption: slot.interruption,
                            note: slot.note,
                        },
                        true
                    );
                    if (slot.cooling && slotId !== undefined) {
                        await insert(transaction, 'cooling_follow_ups', {
                            slot_record_id: slotId,
                            temperature: slot.cooling.temperature,
                            measured_at: slot.cooling.measuredAt,
                        });
                    }
                }
                for (const event of sheet.events) {
                    await insert(transaction, 'hospital_events', {
                        stay_id: stayId,
                        chart_date: event.date,
                        chart_hour: event.hour,
                        kind: event.kind,
                        occurred_at: event.occurredAt,
                    });
                }
                for (const day of sheet.summaries) {
                    await insert(transaction, 'daily_summaries', {
                        stay_id: stayId,
                        chart_date: day.date,
                        morning_blood_pressure: day.morningBloodPressure,
                        afternoon_blood_pressure: day.afternoonBloodPressure,
                        stool: day.stool,
                        urination_count: day.urinationCount,
                        urine_ml: day.urineMl,
                        urine_note: day.urineNote,
                        intake_ml: day.intakeMl,
                        output_ml: day.outputMl,
                        weight_kg: day.weightKg,
                        height_cm: day.heightCm,
                        oxygen_saturation: day.oxygenSaturation,
                    });
                }
            }
            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    }
    console.log(
        `SQL Server 已初始化演示住院号 ${demoSheets.map(sheet => sheet.stay.admissionNo).join('、')}`
    );
} finally {
    await pool.close();
}

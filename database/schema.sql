SET XACT_ABORT ON;

-- 在项目专用数据库执行。已存在的表保留原样。
BEGIN TRANSACTION;
IF SCHEMA_ID(N'bts') IS NULL EXEC(N'CREATE SCHEMA bts');

IF OBJECT_ID(N'bts.stays', N'U') IS NULL
CREATE TABLE bts.stays (
    id INT IDENTITY PRIMARY KEY,
    admission_no NVARCHAR(50) COLLATE Latin1_General_100_BIN2 NOT NULL UNIQUE,
    patient_name NVARCHAR(80) NOT NULL,
    sex NVARCHAR(12) NULL,
    age NVARCHAR(20) NULL,
    department NVARCHAR(80) NULL,
    bed_no NVARCHAR(20) NULL,
    admitted_on DATE NOT NULL,
    discharged_on DATE NULL,
    CONSTRAINT CK_bts_stay_dates CHECK (discharged_on >= admitted_on)
);

IF OBJECT_ID(N'bts.slot_records', N'U') IS NULL
CREATE TABLE bts.slot_records (
    id INT IDENTITY PRIMARY KEY,
    stay_id INT NOT NULL REFERENCES bts.stays(id),
    chart_date DATE NOT NULL,
    chart_hour TINYINT NOT NULL,
    measured_at DATETIME2(0) NULL,
    temperature DECIMAL(4, 1) NULL,
    temperature_site VARCHAR(8) NULL,
    pulse SMALLINT NULL,
    heart_rate SMALLINT NULL,
    respiration SMALLINT NULL,
    pain_score TINYINT NULL,
    interruption VARCHAR(12) NULL,
    note NVARCHAR(100) NULL,
    -- 一个住院日期的每个固定测量时段只允许一条常规记录。
    CONSTRAINT UQ_bts_slot UNIQUE (stay_id, chart_date, chart_hour),
    CONSTRAINT CK_bts_slot_hour CHECK (chart_hour IN (2, 6, 10, 14, 18, 22)),
    -- 拒测、离院、体温不升。是否需要断线由图表规则确定。
    CONSTRAINT CK_bts_interruption CHECK (interruption IN ('refused', 'away', 'unmeasurable')),
    -- 腋温、口温、肛温。
    CONSTRAINT CK_bts_temperature_site CHECK (temperature_site IN ('axillary', 'oral', 'rectal')),
    CONSTRAINT CK_bts_pain_score CHECK (pain_score <= 10),
    CONSTRAINT CK_bts_vital_signs CHECK (pulse >= 0 AND heart_rate >= 0 AND respiration >= 0)
);

IF OBJECT_ID(N'bts.cooling_follow_ups', N'U') IS NULL
CREATE TABLE bts.cooling_follow_ups (
    slot_record_id INT PRIMARY KEY REFERENCES bts.slot_records(id),
    temperature DECIMAL(4, 1) NOT NULL,
    measured_at DATETIME2(0) NULL
);

IF OBJECT_ID(N'bts.hospital_events', N'U') IS NULL
CREATE TABLE bts.hospital_events (
    id INT IDENTITY PRIMARY KEY,
    stay_id INT NOT NULL REFERENCES bts.stays(id),
    chart_date DATE NOT NULL,
    chart_hour TINYINT NOT NULL,
    kind VARCHAR(16) NOT NULL,
    occurred_at DATETIME2(0) NOT NULL,
    CONSTRAINT CK_bts_event_hour CHECK (chart_hour IN (2, 6, 10, 14, 18, 22)),
    -- 入院、转入、转出、手术、分娩、出院、死亡、抱回。
    CONSTRAINT CK_bts_event_kind CHECK (kind IN (
        'admission', 'transfer_in', 'transfer_out', 'operation',
        'delivery', 'discharge', 'death', 'return'
    )),
    CONSTRAINT UQ_bts_event UNIQUE (stay_id, chart_date, chart_hour, kind, occurred_at)
);

IF OBJECT_ID(N'bts.daily_summaries', N'U') IS NULL
CREATE TABLE bts.daily_summaries (
    stay_id INT NOT NULL REFERENCES bts.stays(id),
    chart_date DATE NOT NULL,
    morning_blood_pressure NVARCHAR(30) NULL,
    afternoon_blood_pressure NVARCHAR(30) NULL,
    stool NVARCHAR(30) NULL,
    urination_count SMALLINT NULL,
    urine_ml INT NULL,
    urine_note NVARCHAR(30) NULL,
    intake_ml INT NULL,
    output_ml INT NULL,
    weight_kg DECIMAL(6, 2) NULL,
    height_cm DECIMAL(5, 1) NULL,
    oxygen_saturation NVARCHAR(30) NULL,
    CONSTRAINT PK_bts_daily PRIMARY KEY (stay_id, chart_date),
    CONSTRAINT CK_bts_daily_nonnegative CHECK (
        urination_count >= 0 AND urine_ml >= 0 AND intake_ml >= 0 AND
        output_ml >= 0 AND weight_kg >= 0 AND height_cm >= 0
    )
);
COMMIT TRANSACTION;

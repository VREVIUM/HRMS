package com.vrevium.hris.scheduler.service;

import com.vrevium.hris.att.entity.AttendanceRecord;
import com.vrevium.hris.att.entity.MissingPunch;
import com.vrevium.hris.att.repository.AttendanceRecordRepository;
import com.vrevium.hris.att.repository.MissingPunchRepository;
import com.vrevium.hris.att.service.AttendanceCalculationService;
import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.scheduler.entity.JobRun;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Early-morning scan of yesterday's attendance. A record with an expected shift
 * but no check-in or no check-out becomes an AUTO_DETECTED missing punch. Leave
 * and non-working statuses are intentionally excluded.
 */
@Component
public class MissingPunchDetectionJob implements TenantJob {

    private static final UUID SYSTEM_ACTOR =
            UUID.fromString("00000000-0000-0000-0000-000000000000");

    private static final Set<String> EXCLUDED_STATUSES = Set.of(
            AttendanceRecord.STATUS_ON_LEAVE,
            AttendanceRecord.STATUS_HOLIDAY,
            AttendanceRecord.STATUS_WEEKLY_OFF);

    private final AttendanceRecordRepository attendanceRepository;
    private final MissingPunchRepository missingPunchRepository;
    private final AttendanceCalculationService calculation;
    private final AuditService auditService;

    public MissingPunchDetectionJob(
            AttendanceRecordRepository attendanceRepository,
            MissingPunchRepository missingPunchRepository,
            AttendanceCalculationService calculation,
            AuditService auditService) {
        this.attendanceRepository = attendanceRepository;
        this.missingPunchRepository = missingPunchRepository;
        this.calculation = calculation;
        this.auditService = auditService;
    }

    @Override
    public String name() {
        return JobRun.MISSING_PUNCH_DETECTION;
    }

    @Override
    public int execute(UUID tenantId) {
        LocalDate date = calculation.tenantToday(tenantId).minusDays(1);
        List<AttendanceRecord> records = attendanceRepository.findForDate(date);
        int processed = 0;

        for (AttendanceRecord record : records) {
            if (record.getExpectedStartAt() == null
                    || record.getExpectedEndAt() == null) {
                continue;
            }
            boolean missingIn = record.getCheckInAt() == null;
            boolean missingOut = record.getCheckOutAt() == null;
            if (!missingIn && !missingOut) {
                continue;
            }
            if (EXCLUDED_STATUSES.contains(record.getAttendanceStatus())) {
                continue;
            }
            if (missingPunchRepository.existsForEmployeeAndDate(
                    record.getEmployeeId(), date)) {
                continue;
            }
            missingPunchRepository.saveAndFlush(new MissingPunch(
                    tenantId,
                    record.getEmployeeId(),
                    record.getAttendanceId(),
                    date,
                    record.getExpectedStartAt(),
                    record.getExpectedEndAt(),
                    record.getCheckInAt(),
                    record.getCheckOutAt(),
                    SYSTEM_ACTOR));
            processed++;
        }

        auditService.recordSystem(tenantId, "MISSING_PUNCH_DETECTION_JOB_RUN", "JOB_RUN",
                null, Map.of("jobName", name(), "processedCount", processed));
        return processed;
    }
}

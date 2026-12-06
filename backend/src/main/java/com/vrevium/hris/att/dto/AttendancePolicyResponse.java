package com.vrevium.hris.att.dto;

import java.time.Instant;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

public record AttendancePolicyResponse(
        UUID attendancePolicyId,
        String policyName,
        LocalTime standardStartTime,
        LocalTime standardEndTime,
        int gracePeriodMinutes,
        int earlyDepartureGraceMinutes,
        int halfDayMinimumMinutes,
        int fullDayMinimumMinutes,
        List<Integer> weeklyOffDays,
        int maxRegularizationDaysBack,
        String description,
        boolean active,
        Instant createdAt,
        Instant updatedAt) {
}

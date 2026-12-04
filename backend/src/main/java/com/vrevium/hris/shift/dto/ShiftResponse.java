package com.vrevium.hris.shift.dto;

import java.time.Instant;
import java.time.LocalTime;
import java.util.List;

public record ShiftResponse(
        java.util.UUID shiftId,
        String shiftCode,
        String shiftName,
        LocalTime startTime,
        LocalTime endTime,
        boolean isOvernight,
        int breakDurationMinutes,
        int gracePeriodMinutes,
        List<Integer> workingDays,
        String workingDaysSummary,
        String weeklyOffSummary,
        String description,
        boolean active,
        Instant createdAt,
        Instant updatedAt
) {
}

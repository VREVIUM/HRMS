package com.vrevium.hris.att.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record AttendanceHolidayResponse(
        UUID holidayId,
        LocalDate holidayDate,
        String holidayName,
        UUID applicableWorkLocationId,
        String applicableWorkLocationName,
        String description,
        Instant createdAt,
        Instant updatedAt) {
}

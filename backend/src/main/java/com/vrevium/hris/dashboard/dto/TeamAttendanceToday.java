package com.vrevium.hris.dashboard.dto;

import java.time.LocalDate;

public record TeamAttendanceToday(
        LocalDate date,
        long present,
        long workFromHome,
        long halfDays,
        long absent,
        long onLeave,
        long weeklyOff,
        long holiday,
        long notMarked) {
}

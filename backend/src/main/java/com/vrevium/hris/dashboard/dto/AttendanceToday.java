package com.vrevium.hris.dashboard.dto;

import java.time.LocalDate;

public record AttendanceToday(
        LocalDate date,
        long present,
        long absent,
        long onLeave,
        long weeklyOff,
        long holiday,
        long notMarked) {
}

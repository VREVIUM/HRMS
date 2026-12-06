package com.vrevium.hris.dashboard.dto;

import java.time.LocalDate;

public record TeamAttendanceToday(
        LocalDate date,
        long present,
        long absent,
        long onLeave,
        long notMarked) {
}

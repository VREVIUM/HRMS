package com.vrevium.hris.lev.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record LeaveBalanceAdjustRequest(
        BigDecimal days,
        String reason,
        LocalDate effectiveDate) {
}

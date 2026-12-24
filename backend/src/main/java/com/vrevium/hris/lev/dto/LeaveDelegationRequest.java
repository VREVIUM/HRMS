package com.vrevium.hris.lev.dto;

import java.time.LocalDate;
import java.util.UUID;

public record LeaveDelegationRequest(
        UUID delegateEmployeeId,
        LocalDate startDate,
        LocalDate endDate,
        String reason) {
}

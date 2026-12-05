package com.vrevium.hris.shift.dto;

import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;

public record EndShiftAssignmentRequest(
        @NotNull(message = "Effective to date is required")
        LocalDate effectiveTo
) {
}

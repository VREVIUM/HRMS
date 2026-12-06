package com.vrevium.hris.att.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;

public record AttendanceCorrectionRequest(
        @NotNull String status,
        LocalDateTime checkInAt,
        LocalDateTime checkOutAt,
        @NotBlank @Size(max = 1000) String changeReason,
        @Size(max = 1000) String remarks) {
}

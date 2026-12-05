package com.vrevium.hris.att.dto;

import jakarta.validation.constraints.Size;

public record AttendanceCheckOutRequest(
        @Size(max = 500) String remarks) {
}

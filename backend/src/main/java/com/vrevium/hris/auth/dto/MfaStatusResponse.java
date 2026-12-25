package com.vrevium.hris.auth.dto;

public record MfaStatusResponse(
        boolean enabled,
        boolean pendingEnrollment
) {
}

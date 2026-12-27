package com.vrevium.hris.auth.dto;

public record StepUpResponse(
        String stepUpToken,
        long expiresInSeconds
) {
}

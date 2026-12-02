package com.vrevium.hris.exception;

import java.time.Instant;
import java.util.UUID;

public record ErrorResponse(
    String code,
    String message,
    String correlationId,
    Instant timestamp
) {
    public static ErrorResponse of(String code, String message, String correlationId) {
        return new ErrorResponse(code, message, correlationId, Instant.now());
    }

    public static ErrorResponse of(String code, String message) {
        return of(code, message, UUID.randomUUID().toString());
    }
}
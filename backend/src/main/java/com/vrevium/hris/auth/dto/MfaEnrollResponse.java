package com.vrevium.hris.auth.dto;

public record MfaEnrollResponse(
        String secret,
        String otpauthUri,
        String issuer,
        String account
) {
}

package com.vrevium.hris.auth.dto;

public record RefreshResponse(
        String accessToken,
        long expiresInSeconds
) {
}

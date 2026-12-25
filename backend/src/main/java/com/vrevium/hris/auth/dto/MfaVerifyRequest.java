package com.vrevium.hris.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record MfaVerifyRequest(
        @NotBlank(message = "Authenticator code is required")
        @Size(max = 64, message = "Authenticator code is too long")
        String code
) {
}

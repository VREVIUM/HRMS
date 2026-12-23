package com.vrevium.hris.tenant.dto;

import java.util.UUID;

public record RegisteredTenantResponse(
        UUID tenantId,
        UUID tenantUserId,
        String slug,
        String tenantAdminEmail,
        String verificationEmailStatus
) {
}

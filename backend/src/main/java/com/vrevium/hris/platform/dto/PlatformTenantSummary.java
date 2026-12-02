package com.vrevium.hris.platform.dto;

import java.time.Instant;
import java.util.UUID;

public record PlatformTenantSummary(
        UUID tenantId,
        String slug,
        String displayName,
        short status,
        Instant createdAt
) {
}

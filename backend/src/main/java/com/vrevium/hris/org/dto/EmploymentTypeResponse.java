package com.vrevium.hris.org.dto;

import java.time.Instant;
import java.util.UUID;

public record EmploymentTypeResponse(
        UUID employmentTypeId,
        String employmentTypeCode,
        String employmentTypeName,
        String description,
        boolean active,
        Instant createdAt,
        Instant updatedAt
) {
}

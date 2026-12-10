package com.vrevium.hris.org.dto;

import java.time.Instant;
import java.util.UUID;

public record OrganizationProfileResponse(
        UUID organizationProfileId,
        UUID tenantId,
        String legalName,
        String logoUrl,
        String website,
        String businessEmail,
        String contactNumber,
        String addressLine1,
        String addressLine2,
        String city,
        String state,
        String pinCode,
        String country,
        String currency,
        String timezone,
        String dateFormat,
        short weekStart,
        short financialYearStartMonth,
        short defaultWorkingDays,
        String employeeCodePrefix,
        Instant createdAt,
        Instant updatedAt
) {
}

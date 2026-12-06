package com.vrevium.hris.dashboard.dto;

public record TenantTotals(
        long totalTenants,
        long activeTenants,
        long suspendedTenants,
        long inactiveTenants) {
}

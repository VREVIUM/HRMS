package com.vrevium.hris.dashboard.dto;

public record EmployeeTotals(
        long totalEmployees,
        long activeEmployees,
        long inactiveEmployees,
        long onNoticeEmployees,
        long terminatedEmployees) {
}

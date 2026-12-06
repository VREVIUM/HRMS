package com.vrevium.hris.dashboard.dto;

public record LeaveSummary(
        long pendingApprovals,
        long approvedThisMonth,
        long employeesOnLeaveToday) {
}

package com.vrevium.hris.dashboard.dto;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * Approved leave starting in the current month, grouped by leave type
 * (DASH-006). Uses the same month window as {@code leave.approvedThisMonth}.
 */
public record LeaveByType(
        UUID leaveTypeId,
        String leaveTypeCode,
        String leaveTypeName,
        long requests,
        BigDecimal days) {
}

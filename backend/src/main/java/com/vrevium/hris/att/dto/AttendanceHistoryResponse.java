package com.vrevium.hris.att.dto;

import com.fasterxml.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.UUID;

public record AttendanceHistoryResponse(
        UUID attendanceHistoryId,
        String changeType,
        JsonNode oldValue,
        JsonNode newValue,
        Instant effectiveFrom,
        UUID changedBy,
        String changeReason) {
}

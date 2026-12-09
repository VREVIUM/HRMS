package com.vrevium.hris.lev.dto;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.UUID;

public record LeaveWorkflowStageResponse(
        UUID stageId,
        int stageOrder,
        String stageName,
        String approverType,
        JsonNode approverConfig,
        boolean isMandatory,
        Integer escalationHours,
        boolean autoApproveOnEscalation) {
}

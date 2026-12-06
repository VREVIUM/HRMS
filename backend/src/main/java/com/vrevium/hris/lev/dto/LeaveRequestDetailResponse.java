package com.vrevium.hris.lev.dto;

import java.util.List;

public record LeaveRequestDetailResponse(
        LeaveRequestResponse request,
        List<LeaveApprovalResponse> approvals) {
}

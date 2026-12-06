package com.vrevium.hris.dashboard.dto;

import java.util.List;

public record ManagerDashboardResponse(
        TeamSummary team,
        TeamAttendanceToday teamAttendanceToday,
        PendingTeamApprovals pendingTeamApprovals,
        List<TeamLeaveCalendarEntry> teamLeaveCalendar) {
}

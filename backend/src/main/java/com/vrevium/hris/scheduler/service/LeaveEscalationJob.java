package com.vrevium.hris.scheduler.service;

import com.vrevium.hris.lev.service.LeaveRequestService;
import com.vrevium.hris.scheduler.entity.JobRun;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * GAP-M6-06: escalates overdue leave approval stages. Runs only when the
 * scheduler is enabled and via the audited manual-run endpoint.
 */
@Component
public class LeaveEscalationJob implements TenantJob {

    private final LeaveRequestService leaveRequestService;

    public LeaveEscalationJob(LeaveRequestService leaveRequestService) {
        this.leaveRequestService = leaveRequestService;
    }

    @Override
    public String name() {
        return JobRun.LEAVE_ESCALATION_SCAN;
    }

    @Override
    public int execute(UUID tenantId) {
        return leaveRequestService.escalateOverdue(tenantId);
    }
}

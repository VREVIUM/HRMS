package com.vrevium.hris.scheduler.service;

import com.vrevium.hris.report.service.ScheduledReportService;
import com.vrevium.hris.scheduler.entity.JobRun;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * GAP-M9-03: runs due scheduled reports for one tenant.
 */
@Component
public class ReportScheduleJob implements TenantJob {

    private final ScheduledReportService scheduledReportService;

    public ReportScheduleJob(ScheduledReportService scheduledReportService) {
        this.scheduledReportService = scheduledReportService;
    }

    @Override
    public String name() {
        return JobRun.REPORT_SCHEDULE_RUN;
    }

    @Override
    public int execute(UUID tenantId) {
        return scheduledReportService.runDue(tenantId);
    }
}

package com.vrevium.hris.scheduler.service;

import com.vrevium.hris.scheduler.entity.JobRun;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Cron dispatch. Only registered when app.scheduler.enabled=true; the default
 * is disabled until an operator verifies backups in production (D-56).
 */
@Component
@ConditionalOnProperty(
        prefix = "app.scheduler",
        name = "enabled",
        havingValue = "true")
public class ScheduledJobTrigger {

    private static final Logger log = LoggerFactory.getLogger(ScheduledJobTrigger.class);

    private final TenantJobRunner runner;

    public ScheduledJobTrigger(TenantJobRunner runner) {
        this.runner = runner;
    }

    @Scheduled(cron = "${app.scheduler.auto-absent-cron:0 15 2 * * *}")
    public void autoAbsent() {
        log.info("Triggering scheduled job {}", JobRun.AUTO_ABSENT_MARKER);
        runner.runForAllTenants(JobRun.AUTO_ABSENT_MARKER);
    }

    @Scheduled(cron = "${app.scheduler.leave-accrual-cron:0 30 2 1 * *}")
    public void leaveAccrual() {
        log.info("Triggering scheduled job {}", JobRun.LEAVE_ACCRUAL);
        runner.runForAllTenants(JobRun.LEAVE_ACCRUAL);
    }

    @Scheduled(cron = "${app.scheduler.retention-cron:0 0 3 * * *}")
    public void auditRetention() {
        log.info("Triggering scheduled job {}", JobRun.AUDIT_RETENTION);
        runner.runForAllTenants(JobRun.AUDIT_RETENTION);
    }
}

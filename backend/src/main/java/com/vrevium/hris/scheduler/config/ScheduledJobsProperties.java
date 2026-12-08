package com.vrevium.hris.scheduler.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.scheduler")
public class ScheduledJobsProperties {

    /**
     * Cron dispatch is disabled until an operator explicitly enables it after
     * backups are verified in production (D-56). Manual triggers remain
     * available to tenant administrators.
     */
    private boolean enabled = false;

    /** 02:15 tenant-local daily. */
    private String autoAbsentCron = "0 15 2 * * *";

    /** 02:30 tenant-local on the first day of each month. */
    private String leaveAccrualCron = "0 30 2 1 * *";

    /** 03:00 daily on the application clock; it only deletes expired rows. */
    private String retentionCron = "0 0 3 * * *";

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public String getAutoAbsentCron() {
        return autoAbsentCron;
    }

    public void setAutoAbsentCron(String autoAbsentCron) {
        this.autoAbsentCron = autoAbsentCron;
    }

    public String getLeaveAccrualCron() {
        return leaveAccrualCron;
    }

    public void setLeaveAccrualCron(String leaveAccrualCron) {
        this.leaveAccrualCron = leaveAccrualCron;
    }

    public String getRetentionCron() {
        return retentionCron;
    }

    public void setRetentionCron(String retentionCron) {
        this.retentionCron = retentionCron;
    }
}

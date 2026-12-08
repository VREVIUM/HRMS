package com.vrevium.hris.scheduler.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Retention window for {@code vrmhr_audit.audit_events} (GAP-012).
 *
 * <p>The default matches the DPDP-aligned 365-day policy documented in
 * {@code OPERATIONS.md}. A value of zero or less disables the purge; the job
 * then records no run rather than deleting anything.</p>
 */
@ConfigurationProperties(prefix = "app.audit")
public class AuditRetentionProperties {

    private int retentionDays = 365;

    public int getRetentionDays() {
        return retentionDays;
    }

    public void setRetentionDays(int retentionDays) {
        this.retentionDays = retentionDays;
    }
}

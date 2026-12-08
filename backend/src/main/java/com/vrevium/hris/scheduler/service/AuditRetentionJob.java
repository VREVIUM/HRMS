package com.vrevium.hris.scheduler.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.scheduler.config.AuditRetentionProperties;
import com.vrevium.hris.scheduler.entity.JobRun;
import jakarta.persistence.EntityManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;

/**
 * Deletes tenant audit events older than the configured retention window
 * (GAP-012).
 *
 * <p>The append-only guarantee is unchanged for every request path. The
 * database trigger only permits DELETE while the transaction-local
 * {@code app.audit_purge} flag is on, and this job is its only setter. Deletes
 * are batched so the first run over a long-lived log does not build one
 * unbounded statement; the whole job still runs in the tenant transaction that
 * {@link TenantJobRunner} owns.</p>
 *
 * <p>Platform-level events ({@code tenant_id IS NULL}) are not touched: this is
 * a per-tenant job under tenant RLS, and platform audit history has its own
 * operator review rather than a tenant retention window.</p>
 */
@Component
public class AuditRetentionJob implements TenantJob {

    static final int BATCH_SIZE = 5_000;

    private static final Logger log = LoggerFactory.getLogger(AuditRetentionJob.class);

    private final EntityManager entityManager;
    private final AuditService auditService;
    private final AuditRetentionProperties properties;

    public AuditRetentionJob(
            EntityManager entityManager,
            AuditService auditService,
            AuditRetentionProperties properties) {
        this.entityManager = entityManager;
        this.auditService = auditService;
        this.properties = properties;
    }

    @Override
    public String name() {
        return JobRun.AUDIT_RETENTION;
    }

    @Override
    public int execute(UUID tenantId) {
        int retentionDays = properties.getRetentionDays();
        if (retentionDays <= 0) {
            log.warn("Audit retention is disabled (app.audit.retention-days={}); skipping tenant {}",
                    retentionDays, tenantId);
            return 0;
        }
        Instant cutoff = Instant.now().minus(retentionDays, ChronoUnit.DAYS);

        entityManager.createNativeQuery(
                        "SELECT set_config('app.audit_purge', 'on', true)")
                .getSingleResult();

        int purged = 0;
        int batch;
        do {
            batch = entityManager.createNativeQuery("""
                            DELETE FROM vrmhr_audit.audit_events
                            WHERE audit_id IN (
                                SELECT audit_id
                                FROM vrmhr_audit.audit_events
                                WHERE tenant_id = ?1
                                  AND occurred_at < ?2
                                ORDER BY occurred_at
                                LIMIT ?3
                            )
                            """)
                    .setParameter(1, tenantId)
                    .setParameter(2, cutoff)
                    .setParameter(3, BATCH_SIZE)
                    .executeUpdate();
            purged += batch;
        } while (batch == BATCH_SIZE);

        // The run itself is audited after the purge; its own timestamp is newer
        // than the cutoff, so it is never part of the same deletion.
        auditService.recordSystem(tenantId, "AUDIT_RETENTION_PURGE", "JOB_RUN", null,
                Map.of(
                        "jobName", name(),
                        "purgedCount", purged,
                        "retentionDays", retentionDays,
                        "cutoff", cutoff.toString()));
        log.info("Audit retention purged {} event(s) for tenant {} (cutoff {})",
                purged, tenantId, cutoff);
        return purged;
    }
}

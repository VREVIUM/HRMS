package com.vrevium.hris.report.service;

import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.auth.service.EmailService;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.report.dto.ReportScheduleRequest;
import com.vrevium.hris.report.dto.ReportScheduleResponse;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * GAP-M9-03: tenant-level scheduled report definitions. A schedule stores the
 * report, format, frequency and tenant-user recipients. Runs render the report
 * through {@link ReportService} and enqueue an email outbox row per recipient.
 */
@Service
public class ScheduledReportService {

    private static final Logger log = LoggerFactory.getLogger(ScheduledReportService.class);
    private static final int MAX_BODY = 60000;

    @PersistenceContext
    private EntityManager entityManager;

    private final ReportService reportService;
    private final AuditActor auditActor;
    private final AuditService auditService;
    private final TenantAwareTransactionCallback transactionCallback;
    private final EmailService emailService;

    public ScheduledReportService(
            ReportService reportService,
            AuditActor auditActor,
            AuditService auditService,
            TenantAwareTransactionCallback transactionCallback,
            EmailService emailService) {
        this.reportService = reportService;
        this.auditActor = auditActor;
        this.auditService = auditService;
        this.transactionCallback = transactionCallback;
        this.emailService = emailService;
    }

    public List<ReportScheduleResponse> list(AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            @SuppressWarnings("unchecked")
            List<Object[]> rows = entityManager.createNativeQuery("""
                    SELECT schedule_id, report_code, format, frequency, recipients,
                           next_run_at, last_run_at, last_status, active, created_at
                    FROM vrmhr_sys.sys_report_schedules
                    WHERE tenant_id = ?1
                    ORDER BY created_at DESC
                    """)
                    .setParameter(1, tenantId)
                    .getResultList();
            List<ReportScheduleResponse> result = new ArrayList<>();
            for (Object[] row : rows) {
                result.add(toResponse(row));
            }
            return result;
        });
    }

    public ReportScheduleResponse create(
            ReportScheduleRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String code = normalizeCode(request.reportCode());
        requireCatalogueAccess(code, principal);
        String format = reportService.reportFormat(
                request.format() == null ? "CSV" : request.format());
        String frequency = normalizeFrequency(request.frequency());
        List<String> recipients = normalizeRecipients(request.recipients());
        Instant nextRunAt = request.nextRunAt() == null
                ? Instant.now().plus(1, ChronoUnit.DAYS)
                : request.nextRunAt();
        return transactionCallback.executeInTenant(tenantId, () -> {
            List<UUID> recipientIds = resolveRecipientIds(tenantId, recipients);
            UUID scheduleId = UUID.randomUUID();
            entityManager.createNativeQuery("""
                    INSERT INTO vrmhr_sys.sys_report_schedules
                        (schedule_id, tenant_id, report_code, format, frequency,
                         recipients, filters, next_run_at, active, created_by)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, TRUE, ?9)
                    """)
                    .setParameter(1, scheduleId)
                    .setParameter(2, tenantId)
                    .setParameter(3, code)
                    .setParameter(4, format)
                    .setParameter(5, frequency)
                    .setParameter(6, String.join(",", recipients))
                    .setParameter(7, serializeFilters(request.filters()))
                    .setParameter(8, Timestamp.from(nextRunAt))
                    .setParameter(9, actorId)
                    .executeUpdate();
            Map<String, Object> metadata = new LinkedHashMap<>();
            metadata.put("reportCode", code);
            metadata.put("format", format);
            metadata.put("frequency", frequency);
            metadata.put("recipientCount", recipientIds.size());
            auditService.record("REPORT_SCHEDULE_CREATED", "REPORT_SCHEDULE",
                    scheduleId, metadata);
            return findById(tenantId, scheduleId);
        });
    }

    public ReportScheduleResponse update(
            UUID scheduleId, ReportScheduleRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String code = normalizeCode(request.reportCode());
        requireCatalogueAccess(code, principal);
        String format = reportService.reportFormat(
                request.format() == null ? "CSV" : request.format());
        String frequency = normalizeFrequency(request.frequency());
        List<String> recipients = normalizeRecipients(request.recipients());
        return transactionCallback.executeInTenant(tenantId, () -> {
            resolveRecipientIds(tenantId, recipients);
            ExistingSchedule existing = requireExisting(tenantId, scheduleId);
            Instant nextRunAt = request.nextRunAt() == null
                    ? existing.nextRunAt()
                    : request.nextRunAt();
            entityManager.createNativeQuery("""
                    UPDATE vrmhr_sys.sys_report_schedules
                       SET report_code = ?1, format = ?2, frequency = ?3,
                           recipients = ?4, filters = ?5, next_run_at = ?6,
                           updated_by = ?7, updated_at = CURRENT_TIMESTAMP,
                           row_version = row_version + 1
                     WHERE tenant_id = ?8 AND schedule_id = ?9
                    """)
                    .setParameter(1, code)
                    .setParameter(2, format)
                    .setParameter(3, frequency)
                    .setParameter(4, String.join(",", recipients))
                    .setParameter(5, serializeFilters(request.filters()))
                    .setParameter(6, Timestamp.from(nextRunAt))
                    .setParameter(7, actorId)
                    .setParameter(8, tenantId)
                    .setParameter(9, scheduleId)
                    .executeUpdate();
            Map<String, Object> metadata = new LinkedHashMap<>();
            metadata.put("reportCode", code);
            metadata.put("format", format);
            metadata.put("frequency", frequency);
            auditService.record("REPORT_SCHEDULE_UPDATED", "REPORT_SCHEDULE",
                    scheduleId, metadata);
            return findById(tenantId, scheduleId);
        });
    }

    public void delete(UUID scheduleId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        transactionCallback.executeInTenant(tenantId, () -> {
            ExistingSchedule existing = requireExisting(tenantId, scheduleId);
            entityManager.createNativeQuery("""
                    DELETE FROM vrmhr_sys.sys_report_schedules
                    WHERE tenant_id = ?1 AND schedule_id = ?2
                    """)
                    .setParameter(1, tenantId)
                    .setParameter(2, scheduleId)
                    .executeUpdate();
            Map<String, Object> metadata = new LinkedHashMap<>();
            metadata.put("reportCode", existing.reportCode());
            auditService.record("REPORT_SCHEDULE_DELETED", "REPORT_SCHEDULE",
                    scheduleId, metadata);
            return null;
        });
    }

    public ReportScheduleResponse runNow(UUID scheduleId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            ExistingSchedule existing = requireExisting(tenantId, scheduleId);
            runInCurrentTransaction(tenantId, existing, principal, "MANUAL");
            return findById(tenantId, scheduleId);
        });
    }

    /**
     * Runs all active schedules whose next run time is due for one tenant.
     * Called by the REPORT_SCHEDULE_RUN scheduler job.
     */
    public int runDue(UUID tenantId) {
        return transactionCallback.executeInTenant(tenantId, () -> {
            @SuppressWarnings("unchecked")
            List<Object[]> rows = entityManager.createNativeQuery("""
                    SELECT schedule_id, report_code, format, frequency, recipients,
                           next_run_at, last_run_at, last_status, active, created_at,
                           created_by, filters
                    FROM vrmhr_sys.sys_report_schedules
                    WHERE tenant_id = ?1 AND active = TRUE AND next_run_at <= CURRENT_TIMESTAMP
                    ORDER BY next_run_at
                    """)
                    .setParameter(1, tenantId)
                    .getResultList();
            int processed = 0;
            for (Object[] row : rows) {
                ExistingSchedule schedule = toExisting(row);
                AuthenticatedUser system = reportService.schedulerPrincipal(
                        tenantId, schedule.createdBy());
                try {
                    runWithPrincipal(tenantId, schedule, system, "SCHEDULED");
                } catch (RuntimeException exception) {
                    log.warn("Scheduled report run failed: tenant={} schedule={}",
                            tenantId, schedule.scheduleId(), exception);
                    entityManager.createNativeQuery("""
                            UPDATE vrmhr_sys.sys_report_schedules
                               SET last_run_at = CURRENT_TIMESTAMP, last_status = 'FAILED',
                                   next_run_at = ?1, updated_at = CURRENT_TIMESTAMP,
                                   row_version = row_version + 1
                             WHERE tenant_id = ?2 AND schedule_id = ?3
                            """)
                            .setParameter(1, Timestamp.from(nextRun(schedule.frequency(), Instant.now())))
                            .setParameter(2, tenantId)
                            .setParameter(3, schedule.scheduleId())
                            .executeUpdate();
                }
                processed++;
            }
            return processed;
        });
    }

    private void runInCurrentTransaction(
            UUID tenantId, ExistingSchedule schedule,
            AuthenticatedUser principal, String trigger) {
        runWithPrincipal(tenantId, schedule, principal, trigger);
    }

    private void runWithPrincipal(
            UUID tenantId, ExistingSchedule schedule,
            AuthenticatedUser principal, String trigger) {
        SecurityContext previousContext = SecurityContextHolder.getContext();
        boolean switched = false;
        if (SecurityContextHolder.getContext().getAuthentication() == null) {
            SecurityContext context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(new UsernamePasswordAuthenticationToken(
                    principal, null, List.of()));
            SecurityContextHolder.setContext(context);
            switched = true;
        }
        try {
            var file = reportService.export(
                    schedule.reportCode(), null, null, null, null, null, null,
                    null, null, schedule.format().toLowerCase(Locale.ROOT), principal);
            String rendered = "XLSX".equals(schedule.format())
                    ? "base64:" + Base64.getEncoder().encodeToString(file.body())
                    : new String(file.body(), StandardCharsets.UTF_8);
            if (rendered.length() > MAX_BODY) {
                rendered = rendered.substring(0, MAX_BODY);
            }
            int rowCount = rendered.isEmpty() ? 0
                    : rendered.split("\\r?\\n", -1).length - 1;
            String title = reportService.reportTitle(schedule.reportCode());
            String subject = "Scheduled report: " + title;
            UUID runId = UUID.randomUUID();
            List<UUID> recipients = resolveRecipientIds(
                    tenantId, schedule.recipients());
            int enqueued = 0;
            for (UUID userId : recipients) {
                String email = findEmail(tenantId, userId);
                String body = "Report: " + title + " (" + schedule.format() + ")\n"
                        + "Rows: " + Math.max(rowCount, 0) + "\n\n" + rendered;
                UUID outboxId = UUID.randomUUID();
                entityManager.createNativeQuery("""
                        INSERT INTO vrmhr_notif.notif_outbox
                            (outbox_id, tenant_id, user_id, template_code,
                             entity_type, entity_id, subject, body, status)
                        VALUES (?1, ?2, ?3, 'REPORT_SCHEDULE_DELIVERED',
                                'REPORT_SCHEDULE_RUN', ?4, ?5, ?6, 'PENDING')
                        """)
                        .setParameter(1, outboxId)
                        .setParameter(2, tenantId)
                        .setParameter(3, userId)
                        .setParameter(4, runId)
                        .setParameter(5, subject)
                        .setParameter(6, body)
                        .executeUpdate();
                String status = "SENT";
                String error = null;
                try {
                    emailService.sendWorkflowEmail(tenantId, email,
                            "REPORT_SCHEDULE_DELIVERED", subject, body);
                } catch (RuntimeException exception) {
                    status = "FAILED";
                    error = exception.getClass().getSimpleName();
                }
                entityManager.createNativeQuery("""
                        UPDATE vrmhr_notif.notif_outbox
                           SET status = ?1, attempts = attempts + 1,
                               last_error = ?2, updated_at = CURRENT_TIMESTAMP,
                               sent_at = CASE WHEN ?1 = 'SENT' THEN CURRENT_TIMESTAMP ELSE NULL END
                         WHERE outbox_id = ?3
                        """)
                        .setParameter(1, status)
                        .setParameter(2, error)
                        .setParameter(3, outboxId)
                        .executeUpdate();
                enqueued++;
            }
            Instant next = nextRun(schedule.frequency(), Instant.now());
            entityManager.createNativeQuery("""
                    UPDATE vrmhr_sys.sys_report_schedules
                       SET last_run_at = CURRENT_TIMESTAMP, last_status = 'SUCCESS',
                           next_run_at = ?1, updated_at = CURRENT_TIMESTAMP,
                           row_version = row_version + 1
                     WHERE tenant_id = ?2 AND schedule_id = ?3
                    """)
                    .setParameter(1, Timestamp.from(next))
                    .setParameter(2, tenantId)
                    .setParameter(3, schedule.scheduleId())
                    .executeUpdate();
            Map<String, Object> metadata = new LinkedHashMap<>();
            metadata.put("reportCode", schedule.reportCode());
            metadata.put("format", schedule.format());
            metadata.put("rowCount", Math.max(rowCount, 0));
            metadata.put("enqueued", enqueued);
            metadata.put("trigger", trigger);
            auditService.record("REPORT_SCHEDULE_RUN", "REPORT_SCHEDULE",
                    schedule.scheduleId(), metadata);
        } finally {
            if (switched) {
                SecurityContextHolder.setContext(previousContext);
            }
        }
    }

    private String serializeFilters(Map<String, Object> filters) {
        if (filters == null || filters.isEmpty()) {
            return "{}";
        }
        StringBuilder builder = new StringBuilder("{");
        boolean first = true;
        for (Map.Entry<String, Object> entry : filters.entrySet()) {
            if (!first) {
                builder.append(',');
            }
            first = false;
            builder.append('"').append(entry.getKey().replace("\"", "\\\""))
                    .append("\":\"")
                    .append(String.valueOf(entry.getValue()).replace("\"", "\\\""))
                    .append('"');
        }
        return builder.append('}').toString();
    }

    private void requireCatalogueAccess(String code, AuthenticatedUser principal) {
        boolean known = reportService.catalogue(principal).stream()
                .anyMatch(item -> item.code().equals(code));
        if (!known) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Unknown report code: " + code);
        }
    }

    private String normalizeCode(String code) {
        if (code == null || code.isBlank()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Report code is required");
        }
        String normalized = code.trim().toUpperCase(Locale.ROOT);
        reportService.reportTitle(normalized);
        return normalized;
    }

    private String normalizeFrequency(String frequency) {
        String normalized = frequency == null ? "" : frequency.trim().toUpperCase(Locale.ROOT);
        if (!List.of("DAILY", "WEEKLY", "MONTHLY").contains(normalized)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Frequency must be DAILY, WEEKLY or MONTHLY");
        }
        return normalized;
    }

    private List<String> normalizeRecipients(List<String> recipients) {
        if (recipients == null || recipients.isEmpty()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "At least one recipient is required");
        }
        List<String> normalized = new ArrayList<>();
        for (String recipient : recipients) {
            if (recipient == null || recipient.isBlank()) {
                continue;
            }
            String email = recipient.trim().toLowerCase(Locale.ROOT);
            if (!email.contains("@") || email.length() > 255) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                        "Invalid recipient email: " + email);
            }
            if (!normalized.contains(email)) {
                normalized.add(email);
            }
        }
        if (normalized.isEmpty()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "At least one recipient is required");
        }
        return normalized;
    }

    private List<UUID> resolveRecipientIds(UUID tenantId, List<String> emails) {
        List<UUID> ids = new ArrayList<>();
        for (String email : emails) {
            @SuppressWarnings("unchecked")
            List<UUID> found = entityManager.createNativeQuery("""
                    SELECT tenant_user_id FROM vrmhr_tenant.tenant_users
                    WHERE tenant_id = ?1 AND lower(email) = ?2
                      AND is_active = TRUE AND is_deleted = FALSE
                    """)
                    .setParameter(1, tenantId)
                    .setParameter(2, email.toLowerCase(Locale.ROOT))
                    .getResultList();
            if (found.isEmpty()) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                        "Recipient is not an active user in this tenant: " + email);
            }
            ids.add(found.get(0));
        }
        return ids;
    }

    private String findEmail(UUID tenantId, UUID userId) {
        @SuppressWarnings("unchecked")
        List<String> found = entityManager.createNativeQuery("""
                SELECT email FROM vrmhr_tenant.tenant_users
                WHERE tenant_id = ?1 AND tenant_user_id = ?2
                """)
                .setParameter(1, tenantId)
                .setParameter(2, userId)
                .getResultList();
        return found.isEmpty() ? null : found.get(0);
    }

    private ReportScheduleResponse findById(UUID tenantId, UUID scheduleId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery("""
                SELECT schedule_id, report_code, format, frequency, recipients,
                       next_run_at, last_run_at, last_status, active, created_at
                FROM vrmhr_sys.sys_report_schedules
                WHERE tenant_id = ?1 AND schedule_id = ?2
                """)
                .setParameter(1, tenantId)
                .setParameter(2, scheduleId)
                .getResultList();
        if (rows.isEmpty()) {
            throw new BusinessException(HttpStatus.NOT_FOUND, "NOT_FOUND",
                    "Report schedule not found");
        }
        return toResponse(rows.get(0));
    }

    private ExistingSchedule requireExisting(UUID tenantId, UUID scheduleId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery("""
                SELECT schedule_id, report_code, format, frequency, recipients,
                       next_run_at, last_run_at, last_status, active, created_at,
                       created_by, filters
                FROM vrmhr_sys.sys_report_schedules
                WHERE tenant_id = ?1 AND schedule_id = ?2
                """)
                .setParameter(1, tenantId)
                .setParameter(2, scheduleId)
                .getResultList();
        if (rows.isEmpty()) {
            throw new BusinessException(HttpStatus.NOT_FOUND, "NOT_FOUND",
                    "Report schedule not found");
        }
        return toExisting(rows.get(0));
    }

    private ReportScheduleResponse toResponse(Object[] row) {
        return new ReportScheduleResponse(
                (UUID) row[0],
                (String) row[1],
                (String) row[2],
                (String) row[3],
                splitRecipients((String) row[4]),
                toInstant(row[5]),
                toInstant(row[6]),
                (String) row[7],
                Boolean.TRUE.equals(row[8]),
                toInstant(row[9]));
    }

    private ExistingSchedule toExisting(Object[] row) {
        return new ExistingSchedule(
                (UUID) row[0],
                (String) row[1],
                (String) row[2],
                (String) row[3],
                splitRecipients((String) row[4]),
                toInstant(row[5]),
                (UUID) row[10],
                (String) row[11]);
    }

    private List<String> splitRecipients(String raw) {
        List<String> list = new ArrayList<>();
        if (raw == null || raw.isBlank()) {
            return list;
        }
        for (String part : raw.split(",")) {
            if (!part.isBlank()) {
                list.add(part.trim());
            }
        }
        return list;
    }

    private Instant toInstant(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Instant instant) {
            return instant;
        }
        if (value instanceof Timestamp timestamp) {
            return timestamp.toInstant();
        }
        if (value instanceof java.time.OffsetDateTime offset) {
            return offset.toInstant();
        }
        return null;
    }

    private Instant nextRun(String frequency, Instant from) {
        return switch (frequency) {
            case "WEEKLY" -> from.plus(7, ChronoUnit.DAYS);
            case "MONTHLY" -> from.plus(30, ChronoUnit.DAYS);
            default -> from.plus(1, ChronoUnit.DAYS);
        };
    }

    private record ExistingSchedule(
            UUID scheduleId,
            String reportCode,
            String format,
            String frequency,
            List<String> recipients,
            Instant nextRunAt,
            UUID createdBy,
            String filters) {
    }
}

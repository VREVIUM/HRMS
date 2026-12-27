package com.vrevium.hris.privacy.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.privacy.config.BreachNotificationProperties;
import com.vrevium.hris.privacy.dto.BreachDtos.BreachIncidentResponse;
import com.vrevium.hris.privacy.dto.BreachDtos.CreateBreachRequest;
import com.vrevium.hris.privacy.dto.BreachDtos.UpdateBreachRequest;
import com.vrevium.hris.privacy.entity.BreachIncident;
import com.vrevium.hris.privacy.repository.BreachIncidentRepository;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.PlatformAdminTransactionCallback;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * GAP-M10-05: personal-data breach register with tenant/platform scope,
 * status transitions, deadline reminders and audit trail.
 */
@Service
public class BreachRegisterService {

    private static final Set<String> CATEGORIES =
            Set.of("CONFIDENTIALITY", "INTEGRITY", "AVAILABILITY");
    private static final Set<String> SEVERITIES =
            Set.of("LOW", "MEDIUM", "HIGH", "CRITICAL");
    private static final Map<String, Set<String>> TRANSITIONS = Map.of(
            "DETECTED", Set.of("ASSESSED", "CONTAINED"),
            "ASSESSED", Set.of("CONTAINED", "NOTIFIED"),
            "CONTAINED", Set.of("NOTIFIED", "CLOSED"),
            "NOTIFIED", Set.of("CLOSED"),
            "CLOSED", Set.of());
    private static final DateTimeFormatter REFERENCE_DATE =
            DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneOffset.UTC);

    private final BreachIncidentRepository repository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final PlatformAdminTransactionCallback platformAdminCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;
    private final BreachNotificationProperties properties;
    private final JdbcTemplate jdbcTemplate;

    public BreachRegisterService(
            BreachIncidentRepository repository,
            TenantAwareTransactionCallback transactionCallback,
            PlatformAdminTransactionCallback platformAdminCallback,
            AuditActor auditActor,
            AuditService auditService,
            BreachNotificationProperties properties,
            JdbcTemplate jdbcTemplate) {
        this.repository = repository;
        this.transactionCallback = transactionCallback;
        this.platformAdminCallback = platformAdminCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
        this.properties = properties;
        this.jdbcTemplate = jdbcTemplate;
    }

    public BreachIncidentResponse createTenantIncident(
            CreateBreachRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        return transactionCallback.executeInTenant(tenantId, () -> {
            BreachIncident incident = newIncident(tenantId, request, actorId);
            if (request.affectedTenantId() != null) {
                incident.setAffectedTenantId(request.affectedTenantId());
            }
            repository.saveAndFlush(incident);
            auditService.record("BREACH_INCIDENT_RECORDED", "BREACH_INCIDENT",
                    incident.getIncidentId(),
                    Map.of("referenceNumber", incident.getReferenceNumber(),
                            "severity", incident.getSeverity(),
                            "category", incident.getCategory()));
            notifySecurityContacts(tenantId, incident, "BREACH_INCIDENT_RECORDED",
                    "Personal-data breach recorded",
                    "Breach " + incident.getReferenceNumber() + " was recorded: "
                            + incident.getTitle());
            return toResponse(incident, Instant.now());
        });
    }

    public List<BreachIncidentResponse> listTenantIncidents(AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            Instant now = Instant.now();
            return repository.findByTenantIdAndIsDeletedFalseOrderByDetectedAtDesc(tenantId)
                    .stream().map(incident -> toResponse(incident, now)).toList();
        });
    }

    public BreachIncidentResponse getTenantIncident(
            UUID incidentId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> toResponse(
                requireTenantIncident(incidentId, tenantId), Instant.now()));
    }

    public BreachIncidentResponse updateTenantIncident(
            UUID incidentId, UpdateBreachRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        return transactionCallback.executeInTenant(tenantId, () -> {
            BreachIncident incident = requireTenantIncident(incidentId, tenantId);
            applyUpdate(incident, request, actorId);
            repository.saveAndFlush(incident);
            recordTenantTransitionAudit(tenantId, incident, request, actorId);
            return toResponse(incident, Instant.now());
        });
    }

    public BreachIncidentResponse createPlatformIncident(
            CreateBreachRequest request, AuthenticatedUser principal) {
        UUID actorId = principal.userId();
        return platformAdminCallback.execute(() -> {
            BreachIncident incident = newIncident(null, request, actorId);
            if (request.affectedTenantId() != null) {
                incident.setAffectedTenantId(request.affectedTenantId());
            }
            repository.saveAndFlush(incident);
            auditService.recordPlatformEvent(actorId, "BREACH_INCIDENT_RECORDED",
                    "BREACH_INCIDENT", incident.getIncidentId(),
                    Map.of("referenceNumber", incident.getReferenceNumber(),
                            "severity", incident.getSeverity(),
                            "category", incident.getCategory(),
                            "scope", "PLATFORM"));
            return toResponse(incident, Instant.now());
        });
    }

    public List<BreachIncidentResponse> listPlatformIncidents(AuthenticatedUser principal) {
        return platformAdminCallback.execute(() -> {
            Instant now = Instant.now();
            return repository.findByIsDeletedFalseOrderByDetectedAtDesc()
                    .stream().map(incident -> toResponse(incident, now)).toList();
        });
    }

    public BreachIncidentResponse getPlatformIncident(
            UUID incidentId, AuthenticatedUser principal) {
        return platformAdminCallback.execute(() -> toResponse(
                requirePlatformIncident(incidentId), Instant.now()));
    }

    public BreachIncidentResponse updatePlatformIncident(
            UUID incidentId, UpdateBreachRequest request, AuthenticatedUser principal) {
        UUID actorId = principal.userId();
        return platformAdminCallback.execute(() -> {
            BreachIncident incident = requirePlatformIncident(incidentId);
            applyUpdate(incident, request, actorId);
            repository.saveAndFlush(incident);
            String action = "CLOSED".equals(incident.getStatus())
                    ? "BREACH_INCIDENT_CLOSED"
                    : "NOTIFIED".equals(incident.getStatus())
                    ? "BREACH_INCIDENT_NOTIFIED"
                    : "BREACH_INCIDENT_UPDATED";
            auditService.recordPlatformEvent(actorId, action, "BREACH_INCIDENT",
                    incident.getIncidentId(),
                    Map.of("status", incident.getStatus(),
                            "referenceNumber", incident.getReferenceNumber(),
                            "scope", "PLATFORM"));
            return toResponse(incident, Instant.now());
        });
    }

    /**
     * Runs inside the tenant transaction for the scheduled reminder job.
     * Notifies tenant security contacts when an open incident's board
     * notification or detailed report deadline is within 24 hours, at most
     * once per 20 hours per incident.
     */
    public int runRemindersForTenant(UUID tenantId) {
        Instant now = Instant.now();
        List<BreachIncident> open = repository
                .findByTenantIdAndStatusNotAndIsDeletedFalseOrderByDetectedAtDesc(
                        tenantId, "CLOSED");
        int sent = 0;
        for (BreachIncident incident : open) {
            boolean boardDue = incident.getNotifiedBoardAt() == null
                    && incident.getBoardNotificationDeadline() != null
                    && !incident.getBoardNotificationDeadline()
                    .isAfter(now.plus(Duration.ofHours(24)));
            if (!boardDue) {
                continue;
            }
            if (incident.getLastReminderSentAt() != null
                    && incident.getLastReminderSentAt()
                    .isAfter(now.minus(Duration.ofHours(20)))) {
                continue;
            }
            String deadlineText = incident.getBoardNotificationDeadline().toString();
            notifySecurityContacts(tenantId, incident, "BREACH_DEADLINE_REMINDER",
                    "Breach notification deadline approaching",
                    "Breach " + incident.getReferenceNumber()
                            + " board notification is due by " + deadlineText + ".");
            incident.markReminderSent(now);
            repository.saveAndFlush(incident);
            auditService.recordSystem(tenantId, "BREACH_DEADLINE_REMINDER_SENT",
                    "BREACH_INCIDENT", incident.getIncidentId(),
                    Map.of("referenceNumber", incident.getReferenceNumber(),
                            "boardNotificationDeadline", deadlineText));
            sent++;
        }
        return sent;
    }

    private BreachIncident newIncident(
            UUID tenantId, CreateBreachRequest request, UUID actorId) {
        String category = normalize(request.category(), "category");
        String severity = normalize(request.severity(), "severity");
        if (!CATEGORIES.contains(category)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Breach category must be CONFIDENTIALITY, INTEGRITY or AVAILABILITY");
        }
        if (!SEVERITIES.contains(severity)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Breach severity must be LOW, MEDIUM, HIGH or CRITICAL");
        }
        Instant detectedAt = request.detectedAt() != null
                ? request.detectedAt() : Instant.now();
        if (detectedAt.isAfter(Instant.now().plus(Duration.ofMinutes(5)))) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Detected time cannot be in the future");
        }
        Instant boardDeadline = detectedAt.plus(
                properties.getBoardNotificationHours(), ChronoUnit.HOURS);
        Instant reportDeadline = detectedAt.plus(
                properties.getDetailedReportDays(), ChronoUnit.DAYS);
        return new BreachIncident(
                UUID.randomUUID(),
                tenantId,
                reference(detectedAt),
                request.title().trim(),
                request.description().trim(),
                category,
                severity,
                detectedAt,
                boardDeadline,
                reportDeadline,
                actorId);
    }

    private void applyUpdate(BreachIncident incident, UpdateBreachRequest request, UUID actorId) {
        if (request == null || request.status() == null || request.status().isBlank()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Status is required");
        }
        boolean detailsChanged = false;
        String title = incident.getTitle();
        String description = incident.getDescription();
        String category = incident.getCategory();
        String severity = incident.getSeverity();
        String rootCause = incident.getRootCause();
        String remediation = incident.getRemediation();
        if (request.title() != null && !request.title().isBlank()) {
            title = request.title().trim();
            detailsChanged = true;
        }
        if (request.description() != null && !request.description().isBlank()) {
            description = request.description().trim();
            detailsChanged = true;
        }
        if (request.category() != null && !request.category().isBlank()) {
            category = normalize(request.category(), "category");
            if (!CATEGORIES.contains(category)) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                        "Breach category must be CONFIDENTIALITY, INTEGRITY or AVAILABILITY");
            }
            detailsChanged = true;
        }
        if (request.severity() != null && !request.severity().isBlank()) {
            severity = normalize(request.severity(), "severity");
            if (!SEVERITIES.contains(severity)) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                        "Breach severity must be LOW, MEDIUM, HIGH or CRITICAL");
            }
            detailsChanged = true;
        }
        if (request.rootCause() != null) {
            rootCause = request.rootCause().trim();
            detailsChanged = true;
        }
        if (request.remediation() != null) {
            remediation = request.remediation().trim();
            detailsChanged = true;
        }
        if (request.affectedTenantId() != null) {
            incident.setAffectedTenantId(request.affectedTenantId());
            detailsChanged = true;
        }
        if (detailsChanged) {
            incident.updateDetails(title, description, category, severity,
                    rootCause, remediation, actorId);
        }

        String target = normalize(request.status(), "status");
        String current = incident.getStatus();
        if (target.equals(current)) {
            if ("NOTIFIED".equals(current)) {
                boolean markBoard = Boolean.TRUE.equals(request.boardNotified())
                        && incident.getNotifiedBoardAt() == null;
                boolean markAffected = Boolean.TRUE.equals(request.affectedNotified())
                        && incident.getNotifiedAffectedAt() == null;
                if (markBoard || markAffected) {
                    Instant now = Instant.now();
                    incident.transition(current, null, null,
                            markBoard ? now : null, markAffected ? now : null, null, actorId);
                    return;
                }
            }
            if (!detailsChanged) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                        "No changes were supplied");
            }
            return;
        }
        if (!TRANSITIONS.getOrDefault(current, Set.of()).contains(target)) {
            throw new BusinessException(HttpStatus.CONFLICT, "INVALID_BREACH_STATUS_TRANSITION",
                    "Cannot move breach incident from " + current + " to " + target);
        }
        Instant now = Instant.now();
        Instant assessedAt = null;
        Instant containedAt = null;
        Instant notifiedBoardAt = null;
        Instant notifiedAffectedAt = null;
        Instant closedAt = null;
        if ("ASSESSED".equals(target)) {
            assessedAt = now;
        } else if ("CONTAINED".equals(target)) {
            containedAt = now;
        } else if ("NOTIFIED".equals(target)) {
            boolean board = Boolean.TRUE.equals(request.boardNotified())
                    || incident.getNotifiedBoardAt() != null;
            boolean affected = Boolean.TRUE.equals(request.affectedNotified())
                    || incident.getNotifiedAffectedAt() != null;
            if (!board && !affected) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                        "Record at least one notification target (board or affected persons)");
            }
            notifiedBoardAt = Boolean.TRUE.equals(request.boardNotified()) ? now : null;
            notifiedAffectedAt = Boolean.TRUE.equals(request.affectedNotified()) ? now : null;
        } else if ("CLOSED".equals(target)) {
            closedAt = now;
        }
        incident.transition(target, assessedAt, containedAt,
                notifiedBoardAt, notifiedAffectedAt, closedAt, actorId);
    }

    private void recordTenantTransitionAudit(
            UUID tenantId, BreachIncident incident, UpdateBreachRequest request, UUID actorId) {
        String action;
        if ("CLOSED".equals(incident.getStatus())) {
            action = "BREACH_INCIDENT_CLOSED";
        } else if ("NOTIFIED".equals(incident.getStatus())) {
            action = "BREACH_INCIDENT_NOTIFIED";
        } else {
            action = "BREACH_INCIDENT_UPDATED";
        }
        auditService.record(action, "BREACH_INCIDENT", incident.getIncidentId(),
                Map.of("status", incident.getStatus(),
                        "referenceNumber", incident.getReferenceNumber()));
        if ("NOTIFIED".equals(action)) {
            notifySecurityContacts(tenantId, incident, "BREACH_INCIDENT_NOTIFIED",
                    "Personal-data breach notification recorded",
                    "Breach " + incident.getReferenceNumber()
                            + " notification was recorded for the Board and/or affected persons.");
        } else if ("CLOSED".equals(action)) {
            notifySecurityContacts(tenantId, incident, "BREACH_INCIDENT_CLOSED",
                    "Personal-data breach closed",
                    "Breach " + incident.getReferenceNumber() + " was closed.");
        }
    }

    private BreachIncident requireTenantIncident(UUID incidentId, UUID tenantId) {
        return repository.findByIncidentIdAndTenantIdAndIsDeletedFalse(incidentId, tenantId)
                .orElseThrow(() -> new BusinessException(
                        HttpStatus.NOT_FOUND, "BREACH_INCIDENT_NOT_FOUND",
                        "Breach incident not found"));
    }

    private BreachIncident requirePlatformIncident(UUID incidentId) {
        BreachIncident incident = repository.findByIncidentIdAndIsDeletedFalse(incidentId)
                .orElseThrow(() -> new BusinessException(
                        HttpStatus.NOT_FOUND, "BREACH_INCIDENT_NOT_FOUND",
                        "Breach incident not found"));
        if (incident.getTenantId() != null) {
            throw new BusinessException(HttpStatus.NOT_FOUND, "BREACH_INCIDENT_NOT_FOUND",
                    "Breach incident not found");
        }
        return incident;
    }

    private void notifySecurityContacts(
            UUID tenantId,
            BreachIncident incident,
            String templateCode,
            String title,
            String body) {
        List<UUID> recipients = jdbcTemplate.queryForList("""
                SELECT DISTINCT u.tenant_user_id
                FROM vrmhr_tenant.tenant_users u
                JOIN vrmhr_iam.iam_user_role_assignments a
                  ON a.tenant_id = u.tenant_id AND a.tenant_user_id = u.tenant_user_id
                 AND a.is_deleted = FALSE AND a.is_active = TRUE
                JOIN vrmhr_iam.iam_roles r
                  ON r.role_id = a.role_id AND r.is_deleted = FALSE
                WHERE u.tenant_id = ?
                  AND u.is_deleted = FALSE AND u.is_active = TRUE
                  AND r.code IN ('TENANT_ADMIN', 'HR_ADMIN')
                """, UUID.class, tenantId);
        for (UUID userId : recipients) {
            jdbcTemplate.update("""
                    INSERT INTO vrmhr_notif.notif_notifications
                        (notification_id, tenant_id, user_id, template_code, title, body,
                         entity_type, entity_id, action_url, is_read, created_at)
                    VALUES (gen_random_uuid(), ?, ?, ?, ?, ?, 'BREACH_INCIDENT', ?,
                            '/dashboard/privacy/breach-incidents', FALSE, CURRENT_TIMESTAMP)
                    ON CONFLICT DO NOTHING
                    """, tenantId, userId, templateCode, title, body, incident.getIncidentId());
        }
    }

    private BreachIncidentResponse toResponse(BreachIncident incident, Instant now) {
        boolean overdue = incident.getNotifiedBoardAt() == null
                && incident.getStatus() != null
                && !"CLOSED".equals(incident.getStatus())
                && incident.getBoardNotificationDeadline() != null
                && now.isAfter(incident.getBoardNotificationDeadline());
        return new BreachIncidentResponse(
                incident.getIncidentId(),
                incident.getTenantId(),
                incident.getTenantId() == null ? "PLATFORM" : "TENANT",
                incident.getReferenceNumber(),
                incident.getTitle(),
                incident.getDescription(),
                incident.getCategory(),
                incident.getSeverity(),
                incident.getStatus(),
                incident.getDetectedAt(),
                incident.getAssessedAt(),
                incident.getContainedAt(),
                incident.getNotifiedBoardAt(),
                incident.getNotifiedAffectedAt(),
                incident.getClosedAt(),
                incident.getBoardNotificationDeadline(),
                incident.getDetailedReportDeadline(),
                overdue,
                incident.getRootCause(),
                incident.getRemediation(),
                incident.getAffectedTenantId(),
                incident.getCreatedAt(),
                incident.getUpdatedAt());
    }

    private String reference(Instant detectedAt) {
        String suffix = UUID.randomUUID().toString()
                .replace("-", "").substring(0, 6).toUpperCase(Locale.ROOT);
        return "BR-" + REFERENCE_DATE.format(detectedAt) + "-" + suffix;
    }

    private String normalize(String value, String field) {
        if (value == null || value.isBlank()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Breach " + field + " is required");
        }
        return value.trim().toUpperCase(Locale.ROOT);
    }
}

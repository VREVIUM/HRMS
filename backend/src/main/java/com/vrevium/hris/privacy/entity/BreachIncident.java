package com.vrevium.hris.privacy.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "priv_breach_incidents", schema = "vrmhr_priv")
public class BreachIncident {

    @Id
    @Column(name = "incident_id", nullable = false, updatable = false)
    private UUID incidentId;

    @Column(name = "tenant_id", updatable = false)
    private UUID tenantId;

    @Column(name = "reference_number", nullable = false, updatable = false, length = 40)
    private String referenceNumber;

    @Column(nullable = false, length = 255)
    private String title;

    @Column(nullable = false)
    private String description;

    @Column(nullable = false, length = 30)
    private String category;

    @Column(nullable = false, length = 20)
    private String severity;

    @Column(nullable = false, length = 20)
    private String status;

    @Column(name = "detected_at", nullable = false)
    private Instant detectedAt;

    @Column(name = "assessed_at")
    private Instant assessedAt;

    @Column(name = "contained_at")
    private Instant containedAt;

    @Column(name = "notified_board_at")
    private Instant notifiedBoardAt;

    @Column(name = "notified_affected_at")
    private Instant notifiedAffectedAt;

    @Column(name = "closed_at")
    private Instant closedAt;

    @Column(name = "board_notification_deadline", nullable = false)
    private Instant boardNotificationDeadline;

    @Column(name = "detailed_report_deadline", nullable = false)
    private Instant detailedReportDeadline;

    @Column(name = "affected_tenant_id")
    private UUID affectedTenantId;

    @Column(name = "last_reminder_sent_at")
    private Instant lastReminderSentAt;

    @Column(name = "root_cause")
    private String rootCause;

    @Column(name = "remediation")
    private String remediation;

    @Column(name = "is_deleted", nullable = false)
    private boolean isDeleted;

    @Column(name = "created_by", nullable = false, updatable = false)
    private UUID createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_by", nullable = false)
    private UUID updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "row_version", nullable = false)
    private long rowVersion;

    protected BreachIncident() {
    }

    public BreachIncident(
            UUID incidentId,
            UUID tenantId,
            String referenceNumber,
            String title,
            String description,
            String category,
            String severity,
            Instant detectedAt,
            Instant boardNotificationDeadline,
            Instant detailedReportDeadline,
            UUID actorId) {
        this.incidentId = incidentId;
        this.tenantId = tenantId;
        this.referenceNumber = referenceNumber;
        this.title = title;
        this.description = description;
        this.category = category;
        this.severity = severity;
        this.status = "DETECTED";
        this.detectedAt = detectedAt;
        this.boardNotificationDeadline = boardNotificationDeadline;
        this.detailedReportDeadline = detailedReportDeadline;
        this.isDeleted = false;
        this.createdBy = actorId;
        this.createdAt = Instant.now();
        this.updatedBy = actorId;
        this.updatedAt = this.createdAt;
        this.rowVersion = 1;
    }

    public void setAffectedTenantId(UUID affectedTenantId) {
        this.affectedTenantId = affectedTenantId;
    }

    public UUID getAffectedTenantId() {
        return affectedTenantId;
    }

    public void updateDetails(
            String title,
            String description,
            String category,
            String severity,
            String rootCause,
            String remediation,
            UUID actorId) {
        this.title = title;
        this.description = description;
        this.category = category;
        this.severity = severity;
        this.rootCause = rootCause;
        this.remediation = remediation;
        touch(actorId);
    }

    public void transition(
            String status,
            Instant assessedAt,
            Instant containedAt,
            Instant notifiedBoardAt,
            Instant notifiedAffectedAt,
            Instant closedAt,
            UUID actorId) {
        this.status = status;
        if (assessedAt != null) {
            this.assessedAt = assessedAt;
        }
        if (containedAt != null) {
            this.containedAt = containedAt;
        }
        if (notifiedBoardAt != null) {
            this.notifiedBoardAt = notifiedBoardAt;
        }
        if (notifiedAffectedAt != null) {
            this.notifiedAffectedAt = notifiedAffectedAt;
        }
        if (closedAt != null) {
            this.closedAt = closedAt;
        }
        touch(actorId);
    }

    public void markReminderSent(Instant at) {
        this.lastReminderSentAt = at;
    }

    private void touch(UUID actorId) {
        this.updatedBy = actorId;
        this.updatedAt = Instant.now();
        this.rowVersion++;
    }

    public UUID getIncidentId() {
        return incidentId;
    }

    public UUID getTenantId() {
        return tenantId;
    }

    public String getReferenceNumber() {
        return referenceNumber;
    }

    public String getTitle() {
        return title;
    }

    public String getDescription() {
        return description;
    }

    public String getCategory() {
        return category;
    }

    public String getSeverity() {
        return severity;
    }

    public String getStatus() {
        return status;
    }

    public Instant getDetectedAt() {
        return detectedAt;
    }

    public Instant getAssessedAt() {
        return assessedAt;
    }

    public Instant getContainedAt() {
        return containedAt;
    }

    public Instant getNotifiedBoardAt() {
        return notifiedBoardAt;
    }

    public Instant getNotifiedAffectedAt() {
        return notifiedAffectedAt;
    }

    public Instant getClosedAt() {
        return closedAt;
    }

    public Instant getBoardNotificationDeadline() {
        return boardNotificationDeadline;
    }

    public Instant getDetailedReportDeadline() {
        return detailedReportDeadline;
    }

    public Instant getLastReminderSentAt() {
        return lastReminderSentAt;
    }

    public String getRootCause() {
        return rootCause;
    }

    public String getRemediation() {
        return remediation;
    }

    public boolean isDeleted() {
        return isDeleted;
    }

    public UUID getCreatedBy() {
        return createdBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public UUID getUpdatedBy() {
        return updatedBy;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public long getRowVersion() {
        return rowVersion;
    }
}

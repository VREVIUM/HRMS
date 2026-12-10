package com.vrevium.hris.shift.entity;

import com.vrevium.hris.common.persistence.BaseTenantEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** One employee's request to swap a single day's shift with a colleague. */
@Entity
@Table(name = "shift_swap_requests", schema = "vrmhr_shift")
public class ShiftSwapRequest extends BaseTenantEntity {

    public static final String STATUS_PENDING = "PENDING";
    public static final String STATUS_APPROVED = "APPROVED";
    public static final String STATUS_REJECTED = "REJECTED";
    public static final String STATUS_CANCELLED = "CANCELLED";

    @Id
    @Column(name = "swap_request_id", nullable = false, updatable = false)
    private UUID swapRequestId;

    @Column(name = "requester_id", nullable = false, updatable = false)
    private UUID requesterId;

    @Column(name = "target_employee_id", nullable = false, updatable = false)
    private UUID targetEmployeeId;

    @Column(name = "requester_assignment_id", nullable = false, updatable = false)
    private UUID requesterAssignmentId;

    @Column(name = "target_assignment_id", nullable = false, updatable = false)
    private UUID targetAssignmentId;

    @Column(name = "swap_date", nullable = false, updatable = false)
    private LocalDate swapDate;

    @Column(name = "reason", nullable = false)
    private String reason;

    @Column(name = "request_status", nullable = false, length = 20)
    private String requestStatus;

    @Column(name = "requested_at", nullable = false)
    private Instant requestedAt;

    @Column(name = "reviewed_by")
    private UUID reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "review_remarks")
    private String reviewRemarks;

    protected ShiftSwapRequest() {
    }

    public ShiftSwapRequest(
            UUID tenantId,
            UUID requesterId,
            UUID targetEmployeeId,
            UUID requesterAssignmentId,
            UUID targetAssignmentId,
            LocalDate swapDate,
            String reason,
            UUID actorId) {
        this.swapRequestId = UUID.randomUUID();
        initializeCommon(tenantId, actorId);
        this.requesterId = requesterId;
        this.targetEmployeeId = targetEmployeeId;
        this.requesterAssignmentId = requesterAssignmentId;
        this.targetAssignmentId = targetAssignmentId;
        this.swapDate = swapDate;
        this.reason = reason;
        this.requestStatus = STATUS_PENDING;
        this.requestedAt = Instant.now();
    }

    public void approve(UUID reviewerId, String remarks, UUID actorId) {
        this.requestStatus = STATUS_APPROVED;
        this.reviewedBy = reviewerId;
        this.reviewedAt = Instant.now();
        this.reviewRemarks = remarks;
        touch(actorId);
    }

    public void reject(UUID reviewerId, String remarks, UUID actorId) {
        this.requestStatus = STATUS_REJECTED;
        this.reviewedBy = reviewerId;
        this.reviewedAt = Instant.now();
        this.reviewRemarks = remarks;
        touch(actorId);
    }

    public void cancel(UUID actorId, String reason) {
        this.requestStatus = STATUS_CANCELLED;
        this.reviewRemarks = reason;
        touch(actorId);
    }

    public UUID getSwapRequestId() {
        return swapRequestId;
    }

    public UUID getRequesterId() {
        return requesterId;
    }

    public UUID getTargetEmployeeId() {
        return targetEmployeeId;
    }

    public UUID getRequesterAssignmentId() {
        return requesterAssignmentId;
    }

    public UUID getTargetAssignmentId() {
        return targetAssignmentId;
    }

    public LocalDate getSwapDate() {
        return swapDate;
    }

    public String getReason() {
        return reason;
    }

    public String getRequestStatus() {
        return requestStatus;
    }

    public Instant getRequestedAt() {
        return requestedAt;
    }

    public UUID getReviewedBy() {
        return reviewedBy;
    }

    public Instant getReviewedAt() {
        return reviewedAt;
    }

    public String getReviewRemarks() {
        return reviewRemarks;
    }
}

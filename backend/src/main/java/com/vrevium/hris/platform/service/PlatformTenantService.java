package com.vrevium.hris.platform.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.notif.service.WorkflowNotifier;
import jakarta.persistence.EntityManager;
import org.springframework.beans.factory.annotation.Autowired;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.platform.dto.PlatformTenantSummary;
import com.vrevium.hris.platform.dto.TenantStatusHistoryResponse;
import com.vrevium.hris.platform.entity.PlatformUser;
import com.vrevium.hris.platform.repository.PlatformUserRepository;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.entity.Tenant;
import com.vrevium.hris.tenant.entity.TenantStatusHistory;
import com.vrevium.hris.tenant.repository.TenantRepository;
import com.vrevium.hris.tenant.repository.TenantStatusHistoryRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Platform administration service for tenant lifecycle operations.
 *
 * <p>The tenant registry is platform-owned and not RLS-protected. Status
 * changes are written inside a tenant-aware transaction so the audit history
 * row is subject to the same RLS policy as the tenant.</p>
 */
@Service
public class PlatformTenantService {

    private final TenantRepository tenantRepository;
    private final TenantStatusHistoryRepository tenantStatusHistoryRepository;
    private final PlatformUserRepository platformUserRepository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditService auditService;

    @Autowired
    private WorkflowNotifier workflowNotifier;
    @Autowired
    private EntityManager entityManager;

    public PlatformTenantService(
            TenantRepository tenantRepository,
            TenantStatusHistoryRepository tenantStatusHistoryRepository,
            PlatformUserRepository platformUserRepository,
            TenantAwareTransactionCallback transactionCallback,
            AuditService auditService) {
        this.tenantRepository = tenantRepository;
        this.tenantStatusHistoryRepository = tenantStatusHistoryRepository;
        this.platformUserRepository = platformUserRepository;
        this.transactionCallback = transactionCallback;
        this.auditService = auditService;
    }

    public Page<PlatformTenantSummary> listTenants(Pageable pageable) {
        return tenantRepository.findAll(pageable)
                .map(this::toSummary);
    }

    /** WF-TENANT-007: append-only status history for one tenant. */
    public List<TenantStatusHistoryResponse> statusHistory(UUID tenantId) {
        return transactionCallback.executeInTenant(tenantId, () -> {
            tenantRepository.findById(tenantId)
                    .orElseThrow(() -> new BusinessException(
                            HttpStatus.NOT_FOUND,
                            "TENANT_NOT_FOUND",
                            "Tenant was not found"));
            return tenantStatusHistoryRepository
                    .findByTenantIdOrderByCreatedAtAsc(tenantId)
                    .stream()
                    .map(history -> new TenantStatusHistoryResponse(
                            history.getStatusChangeId(),
                            history.getTenantId(),
                            history.getFromStatus(),
                            history.getToStatus(),
                            history.getChangedReason(),
                            history.getChangedBy(),
                            history.getCreatedAt()))
                    .toList();
        });
    }

    public PlatformTenantSummary suspendTenant(UUID tenantId, String reason, UUID actorId) {
        return changeTenantStatus(tenantId, Tenant.STATUS_SUSPENDED, reason, actorId);
    }

    public PlatformTenantSummary activateTenant(UUID tenantId, String reason, UUID actorId) {
        return changeTenantStatus(tenantId, Tenant.STATUS_ACTIVE, reason, actorId);
    }

    private PlatformTenantSummary changeTenantStatus(
            UUID tenantId,
            short newStatus,
            String reason,
            UUID actorId) {
        UUID resolvedActorId = actorId != null ? actorId : defaultActorId();

        return transactionCallback.executeInTenant(tenantId, () -> {
            Tenant tenant = tenantRepository.findById(tenantId)
                    .orElseThrow(() -> new BusinessException(
                            HttpStatus.NOT_FOUND,
                            "TENANT_NOT_FOUND",
                            "Tenant was not found"));

            short previousStatus = tenant.getStatus();
            // PADM-011: same-status call is an idempotent no-op. It writes no
            // duplicate history row and emits no duplicate audit event.
            if (previousStatus == newStatus) {
                return toSummary(tenant);
            }
            String safeReason = reason == null || reason.isBlank()
                    ? defaultReason(newStatus) : reason.trim();
            tenant.changeStatus(newStatus, resolvedActorId);
            tenantRepository.saveAndFlush(tenant);

            tenantStatusHistoryRepository.saveAndFlush(new TenantStatusHistory(
                    tenantId,
                    previousStatus,
                    newStatus,
                    safeReason,
                    resolvedActorId));
            Map<String, Object> auditMetadata = Map.of(
                    "tenantId", tenantId.toString(),
                    "status", newStatus,
                    "fromStatus", previousStatus,
                    "reason", safeReason);
            auditService.recordPlatformTenantEvent(
                    tenantId,
                    resolvedActorId,
                    newStatus == Tenant.STATUS_SUSPENDED
                            ? "TENANT_SUSPENDED"
                            : "TENANT_ACTIVATED",
                    "TENANT",
                    tenantId,
                    auditMetadata);

            String action = newStatus == Tenant.STATUS_SUSPENDED
                    ? "TENANT_SUSPENDED"
                    : "TENANT_ACTIVATED";
            // WF-TENANT-002: platform-scoped audit row so the platform audit
            // view shows platform administrator actions.
            auditService.recordPlatformEvent(resolvedActorId, action, "TENANT", tenantId,
                    auditMetadata);
            // WF-TENANT-001: suspending a tenant revokes every live refresh
            // token immediately; new logins are already blocked by status.
            if (newStatus == Tenant.STATUS_SUSPENDED) {
                entityManager.createNativeQuery("""
                        UPDATE vrmhr_auth.auth_refresh_tokens
                           SET revoked_at = CURRENT_TIMESTAMP
                         WHERE tenant_id = ?1 AND revoked_at IS NULL
                        """)
                        .setParameter(1, tenantId)
                        .executeUpdate();
            }
            // WF-TENANT-004: tell the tenant administrators.
            workflowNotifier.notifyTenantAdmins(
                    tenantId,
                    action,
                    "TENANT",
                    tenantId,
                    "/tenant/subscription",
                    Map.of("reason", safeReason));
            return toSummary(tenant);
        });
    }

    private UUID defaultActorId() {
        PlatformUser actor = platformUserRepository.findFirstByOrderByCreatedAtAsc()
                .orElseThrow(() -> new IllegalStateException("Platform administrator seed is missing"));
        return actor.getPlatformUserId();
    }

    private PlatformTenantSummary toSummary(Tenant tenant) {
        return new PlatformTenantSummary(
                tenant.getTenantId(),
                tenant.getSlug(),
                tenant.getDisplayName(),
                tenant.getBusinessEmail(),
                tenant.getStatus(),
                tenant.getCreatedAt());
    }

    private String defaultReason(short status) {
        return status == Tenant.STATUS_SUSPENDED ? "Tenant suspended" : "Tenant activated";
    }
}

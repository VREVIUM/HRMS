package com.vrevium.hris.platform.service;

import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.platform.dto.PlatformTenantSummary;
import com.vrevium.hris.platform.entity.PlatformUser;
import com.vrevium.hris.platform.repository.PlatformUserRepository;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.entity.Tenant;
import com.vrevium.hris.tenant.entity.TenantStatusHistory;
import com.vrevium.hris.tenant.repository.TenantRepository;
import com.vrevium.hris.tenant.repository.TenantStatusHistoryRepository;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

/**
 * Platform administration service for tenant lifecycle operations.
 *
 * <p>Phase 2 intentionally exposes no HTTP endpoints for this service. HTTP
 * exposure arrives in Phase 3 behind authenticated, JWT-protected platform
 * administrator endpoints.</p>
 */
@Service
public class PlatformTenantService {

    private final TenantRepository tenantRepository;
    private final TenantStatusHistoryRepository tenantStatusHistoryRepository;
    private final PlatformUserRepository platformUserRepository;
    private final TenantAwareTransactionCallback transactionCallback;

    public PlatformTenantService(
            TenantRepository tenantRepository,
            TenantStatusHistoryRepository tenantStatusHistoryRepository,
            PlatformUserRepository platformUserRepository,
            TenantAwareTransactionCallback transactionCallback) {
        this.tenantRepository = tenantRepository;
        this.tenantStatusHistoryRepository = tenantStatusHistoryRepository;
        this.platformUserRepository = platformUserRepository;
        this.transactionCallback = transactionCallback;
    }

    /**
     * Lists all tenants regardless of tenant context. The tenant registry is a
     * platform table and is not RLS-protected.
     */
    public List<PlatformTenantSummary> listTenants() {
        return tenantRepository.findAll(Sort.by(Sort.Direction.ASC, "createdAt"))
                .stream()
                .map(tenant -> new PlatformTenantSummary(
                        tenant.getTenantId(),
                        tenant.getSlug(),
                        tenant.getDisplayName(),
                        tenant.getStatus(),
                        tenant.getCreatedAt()))
                .toList();
    }

    public void suspendTenant(UUID tenantId, String reason) {
        changeTenantStatus(tenantId, Tenant.STATUS_SUSPENDED, reason);
    }

    public void activateTenant(UUID tenantId, String reason) {
        changeTenantStatus(tenantId, Tenant.STATUS_ACTIVE, reason);
    }

    private void changeTenantStatus(UUID tenantId, short newStatus, String reason) {
        PlatformUser actor = platformUserRepository.findFirstByOrderByCreatedAtAsc()
                .orElseThrow(() -> new IllegalStateException("Platform administrator seed is missing"));

        transactionCallback.executeInTenant(tenantId, () -> {
            Tenant tenant = tenantRepository.findById(tenantId)
                    .orElseThrow(() -> new BusinessException(
                            HttpStatus.NOT_FOUND,
                            "TENANT_NOT_FOUND",
                            "Tenant was not found"));

            short previousStatus = tenant.getStatus();
            tenant.changeStatus(newStatus, actor.getPlatformUserId());
            tenantRepository.save(tenant);

            tenantStatusHistoryRepository.save(new TenantStatusHistory(
                    tenantId,
                    previousStatus,
                    newStatus,
                    reason == null || reason.isBlank() ? defaultReason(newStatus) : reason.trim(),
                    actor.getPlatformUserId()));
            return null;
        });
    }

    private String defaultReason(short status) {
        return status == Tenant.STATUS_SUSPENDED ? "Tenant suspended" : "Tenant activated";
    }
}

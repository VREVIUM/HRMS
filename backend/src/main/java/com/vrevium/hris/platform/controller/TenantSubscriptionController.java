package com.vrevium.hris.platform.controller;

import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.platform.dto.PlatformSubscriptionDtos.TenantSubscriptionResponse;
import com.vrevium.hris.platform.dto.PlatformSubscriptionDtos.UsageResponse;
import com.vrevium.hris.platform.service.TenantSubscriptionService;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Tenant-facing subscription and usage. The tenant is always resolved from the
 * JWT principal, never from request input, and the read runs inside a
 * tenant-scoped transaction so the RLS policies on
 * {@code tenant_subscriptions} / {@code tenant_feature_usage} apply.
 */
@RestController
@RequestMapping("/api/v1/tenant")
public class TenantSubscriptionController {

    private final TenantSubscriptionService subscriptionService;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;

    public TenantSubscriptionController(
            TenantSubscriptionService subscriptionService,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor) {
        this.subscriptionService = subscriptionService;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
    }

    @GetMapping("/subscription")
    @PreAuthorize("hasAuthority('TENANT_SETTINGS_MANAGE')")
    public TenantSubscriptionResponse getSubscription(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(
                tenantId, () -> subscriptionService.getSubscription(tenantId));
    }

    @GetMapping("/usage")
    @PreAuthorize("hasAuthority('TENANT_SETTINGS_MANAGE')")
    public List<UsageResponse> getUsage(@AuthenticationPrincipal AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(
                tenantId, () -> subscriptionService.getUsage(tenantId));
    }
}

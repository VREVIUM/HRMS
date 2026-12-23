package com.vrevium.hris.platform.controller;

import com.vrevium.hris.common.dto.PageResponse;
import com.vrevium.hris.platform.dto.PlatformTenantSummary;
import com.vrevium.hris.platform.dto.TenantStatusHistoryResponse;
import com.vrevium.hris.platform.dto.TenantStatusUpdateRequest;
import com.vrevium.hris.platform.service.PlatformTenantService;
import com.vrevium.hris.security.AuthenticatedUser;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/platform/tenants")
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
public class PlatformTenantController {

    private static final int MAX_PAGE_SIZE = 100;

    private final PlatformTenantService platformTenantService;

    public PlatformTenantController(PlatformTenantService platformTenantService) {
        this.platformTenantService = platformTenantService;
    }

    @GetMapping
    public PageResponse<PlatformTenantSummary> listTenants(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        return PageResponse.from(platformTenantService.listTenants(
                PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.ASC, "createdAt"))));
    }

    @GetMapping("/{tenantId}/status-history")
    public List<TenantStatusHistoryResponse> statusHistory(@PathVariable UUID tenantId) {
        return platformTenantService.statusHistory(tenantId);
    }

    @PatchMapping("/{tenantId}/status")
    public PlatformTenantSummary updateStatus(
            @PathVariable UUID tenantId,
            @Valid @RequestBody TenantStatusUpdateRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return switch (request.status()) {
            case "SUSPENDED" -> platformTenantService.suspendTenant(
                    tenantId, request.reason(), principal.userId());
            case "ACTIVE" -> platformTenantService.activateTenant(
                    tenantId, request.reason(), principal.userId());
            default -> throw new IllegalArgumentException("Unsupported tenant status");
        };
    }
}

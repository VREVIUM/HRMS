package com.vrevium.hris.tenant.controller;

import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.dto.TenantUserRoleResponse;
import com.vrevium.hris.tenant.dto.UserRoleAssignRequest;
import com.vrevium.hris.tenant.service.TenantRoleService;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * GAP-M1-05: tenant user list with role assignment.
 */
@RestController
@RequestMapping("/api/v1/tenant/users")
public class TenantUserRoleController {

    private final TenantRoleService tenantRoleService;

    public TenantUserRoleController(TenantRoleService tenantRoleService) {
        this.tenantRoleService = tenantRoleService;
    }

    @GetMapping
    @PreAuthorize("hasAnyAuthority('TENANT_SETTINGS_MANAGE','TENANT_USER_MANAGE')")
    public List<TenantUserRoleResponse> list(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return tenantRoleService.listUsers(principal);
    }

    @PutMapping("/{userId}/role")
    @PreAuthorize("hasAnyAuthority('TENANT_SETTINGS_MANAGE','TENANT_USER_MANAGE')")
    public TenantUserRoleResponse assign(
            @PathVariable UUID userId,
            @Valid @RequestBody UserRoleAssignRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return tenantRoleService.assignUserRole(userId, request, principal);
    }
}

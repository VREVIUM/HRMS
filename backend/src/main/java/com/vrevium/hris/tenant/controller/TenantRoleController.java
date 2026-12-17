package com.vrevium.hris.tenant.controller;

import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.dto.TenantRolePermissionsResponse;
import com.vrevium.hris.tenant.dto.TenantRoleResponse;
import com.vrevium.hris.tenant.service.TenantRoleService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Phase 16 RBAC read APIs. The four tenant roles are built-in reference data,
 * so this controller is intentionally read-only; role creation and deletion
 * stay outside tenant scope.
 */
@RestController
@RequestMapping("/api/v1/tenant/roles")
public class TenantRoleController {

    private final TenantRoleService tenantRoleService;

    public TenantRoleController(TenantRoleService tenantRoleService) {
        this.tenantRoleService = tenantRoleService;
    }

    @GetMapping
    @PreAuthorize("hasAnyAuthority('TENANT_SETTINGS_MANAGE','TENANT_USER_MANAGE')")
    public List<TenantRoleResponse> list(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return tenantRoleService.list(principal);
    }

    @GetMapping("/{roleCode}/permissions")
    @PreAuthorize("hasAnyAuthority('TENANT_SETTINGS_MANAGE','TENANT_USER_MANAGE')")
    public TenantRolePermissionsResponse permissions(
            @PathVariable String roleCode,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return tenantRoleService.permissions(roleCode, principal);
    }
}

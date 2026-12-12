package com.vrevium.hris.tenant.dto;

import java.util.List;

public record TenantRolePermissionsResponse(
        String roleCode,
        String roleName,
        int permissionCount,
        List<TenantRolePermissionResponse> permissions) {
}

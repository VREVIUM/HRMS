package com.vrevium.hris.tenant.service;

import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.dto.TenantRolePermissionResponse;
import com.vrevium.hris.tenant.dto.TenantRolePermissionsResponse;
import com.vrevium.hris.tenant.dto.TenantRoleResponse;
import jakarta.persistence.EntityManager;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.sql.Date;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Read-only view of the seeded tenant RBAC catalogue (Phase 16).
 *
 * <p>The four tenant roles are global rows ({@code tenant_id IS NULL}); a tenant
 * can inspect them but cannot edit or delete them. Member counts are always
 * scoped to the authenticated tenant.</p>
 */
@Service
public class TenantRoleService {

    /** Fixed display order: the highest-privilege tenant role first. */
    private static final List<String> BUILT_IN_ROLE_CODES =
            List.of("TENANT_ADMIN", "HR_ADMIN", "MANAGER", "EMPLOYEE");

    private static final String ROLE_SELECT = """
            SELECT r.code,
                   r.name,
                   r.status,
                   r.is_active,
                   r.created_at::date,
                   (SELECT COUNT(*)
                      FROM vrmhr_iam.iam_role_permissions rp
                      JOIN vrmhr_iam.iam_permissions p
                        ON p.permission_id = rp.permission_id
                     WHERE rp.role_id = r.role_id
                       AND rp.is_deleted = FALSE
                       AND p.is_deleted = FALSE) AS permission_count,
                   (SELECT COUNT(*)
                      FROM vrmhr_iam.iam_user_role_assignments a
                     WHERE a.role_id = r.role_id
                       AND a.tenant_id = ?1
                       AND a.is_deleted = FALSE
                       AND a.is_active = TRUE) AS member_count
              FROM vrmhr_iam.iam_roles r
             WHERE r.tenant_id IS NULL
               AND r.is_deleted = FALSE
               AND r.code IN ('TENANT_ADMIN', 'HR_ADMIN', 'MANAGER', 'EMPLOYEE')
             ORDER BY CASE r.code
                        WHEN 'TENANT_ADMIN' THEN 1
                        WHEN 'HR_ADMIN' THEN 2
                        WHEN 'MANAGER' THEN 3
                        ELSE 4
                      END
            """;

    private final EntityManager entityManager;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;

    public TenantRoleService(
            EntityManager entityManager,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor) {
        this.entityManager = entityManager;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
    }

    public List<TenantRoleResponse> list(AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            @SuppressWarnings("unchecked")
            List<Object[]> rows = entityManager.createNativeQuery(ROLE_SELECT)
                    .setParameter(1, tenantId)
                    .getResultList();
            return rows.stream().map(this::toResponse).toList();
        });
    }

    public TenantRolePermissionsResponse permissions(String roleCode, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        String code = normalizeRoleCode(roleCode);

        return transactionCallback.executeInTenant(tenantId, () -> {
            @SuppressWarnings("unchecked")
            List<Object[]> roles = entityManager.createNativeQuery("""
                            SELECT role_id, code, name
                              FROM vrmhr_iam.iam_roles
                             WHERE tenant_id IS NULL
                               AND is_deleted = FALSE
                               AND code = ?1
                            """)
                    .setParameter(1, code)
                    .getResultList();
            if (roles.isEmpty()) {
                throw new BusinessException(
                        HttpStatus.NOT_FOUND,
                        "NOT_FOUND",
                        "Role does not exist");
            }
            Object[] role = roles.get(0);
            UUID roleId = (UUID) role[0];

            @SuppressWarnings("unchecked")
            List<Object[]> permissions = entityManager.createNativeQuery("""
                            SELECT p.code, p.description
                              FROM vrmhr_iam.iam_role_permissions rp
                              JOIN vrmhr_iam.iam_permissions p
                                ON p.permission_id = rp.permission_id
                             WHERE rp.role_id = ?1
                               AND rp.is_deleted = FALSE
                               AND p.is_deleted = FALSE
                             ORDER BY p.code
                            """)
                    .setParameter(1, roleId)
                    .getResultList();

            List<TenantRolePermissionResponse> rows = permissions.stream()
                    .map(row -> new TenantRolePermissionResponse(
                            (String) row[0],
                            row[1] == null ? null : (String) row[1]))
                    .toList();
            return new TenantRolePermissionsResponse(
                    (String) role[1], (String) role[2], rows.size(), rows);
        });
    }

    private TenantRoleResponse toResponse(Object[] row) {
        boolean active = Boolean.TRUE.equals(row[3]) && ((Number) row[2]).shortValue() == 1;
        LocalDate createdAt = row[4] instanceof Date date ? date.toLocalDate() : null;
        return new TenantRoleResponse(
                (String) row[0],
                (String) row[1],
                "BUILT_IN",
                active ? "ACTIVE" : "INACTIVE",
                "ENTIRE_COMPANY",
                ((Number) row[5]).longValue(),
                ((Number) row[6]).longValue(),
                createdAt);
    }

    private String normalizeRoleCode(String roleCode) {
        if (roleCode == null || roleCode.isBlank()) {
            throw new BusinessException(
                    HttpStatus.NOT_FOUND, "NOT_FOUND", "Role does not exist");
        }
        String code = roleCode.trim().toUpperCase(Locale.ROOT);
        if (!BUILT_IN_ROLE_CODES.contains(code)) {
            throw new BusinessException(
                    HttpStatus.NOT_FOUND, "NOT_FOUND", "Role does not exist");
        }
        return code;
    }
}

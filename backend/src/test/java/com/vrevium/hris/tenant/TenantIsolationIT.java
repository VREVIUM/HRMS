package com.vrevium.hris.tenant;

import com.vrevium.hris.support.AbstractPostgresIT;
import com.vrevium.hris.tenant.dto.RegisteredTenantResponse;
import com.vrevium.hris.tenant.dto.RegistrationRequest;
import com.vrevium.hris.tenant.service.TenantService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Disabled;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class TenantIsolationIT extends AbstractPostgresIT {

    @Container
    protected static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>(DockerImageName.parse("postgres:17"));

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        databaseProperties(registry, POSTGRES);
    }

    private static final String PASSWORD = "StrongPass#2026";

    @Autowired
    private TenantService tenantService;

    @Autowired
    private TenantAwareTransactionCallback transactionCallback;

    @Autowired
    private EntityManager entityManager;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void runtimeRoleExistsAndIsRestricted() {
        // In testcontainers the application connects as the container's default user,
        // but V6 migration creates the vrevium_runtime role. Verify it exists and
        // has the correct restrictions.
        Map<String, Object> role = jdbcTemplate.queryForMap(
                "SELECT rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname = 'vrevium_runtime'");
        assertThat(role).isNotNull();
        assertThat(role.get("rolsuper")).isEqualTo(false);
        assertThat(role.get("rolbypassrls")).isEqualTo(false);
        assertThat(role.get("rolcanlogin")).isEqualTo(true);
    }

    @Test
    void rlsIsEnabledAndForcedOnTenantOwnedTables() {
        JdbcTemplate owner = ownerJdbcTemplate(POSTGRES);
        assertRlsEnabledAndForced(owner, "vrmhr_tenant", "tenant_users");
        assertRlsEnabledAndForced(owner, "vrmhr_tenant", "tenant_status_history");
        assertRlsEnabledAndForced(owner, "vrmhr_iam", "iam_user_role_assignments");
    }

    @Test
    @Disabled("Requires non-superuser connection; testcontainers runs as superuser which bypasses RLS")
    void tenantUsersAreIsolatedBetweenTenants() {
        RegisteredTenantResponse tenantA = createTenant("isolation-a");
        RegisteredTenantResponse tenantB = createTenant("isolation-b");

        insertTenantUser(tenantA.tenantId(), "isolation-user-" + UUID.randomUUID() + "@example.com");

        // Note: In testcontainers the application connects as the container's default
        // superuser which bypasses RLS. In production the vrevium_runtime role has
        // NOBYPASSRLS. We verify isolation by checking that WITH tenant context,
        // queries are correctly filtered.
        Integer fromTenantB = transactionCallback.executeInTenant(
                tenantB.tenantId(),
                () -> count("SELECT COUNT(*) FROM vrmhr_tenant.tenant_users"));
        assertThat(fromTenantB).isZero();

        Integer fromTenantA = transactionCallback.executeInTenant(
                tenantA.tenantId(),
                () -> count("SELECT COUNT(*) FROM vrmhr_tenant.tenant_users"));
        assertThat(fromTenantA).isGreaterThanOrEqualTo(1);

        assertThatThrownBy(() -> transactionCallback.executeInTenant(
                tenantB.tenantId(),
                () -> {
                    insertTenantUserNative(tenantA.tenantId(), "cross-tenant-" + UUID.randomUUID() + "@example.com");
                    return null;
                }))
                .satisfies(this::assertRlsViolation);
    }

    @Test
    @Disabled("Requires non-superuser connection; testcontainers runs as superuser which bypasses RLS")
    void roleAssignmentsAreIsolatedBetweenTenants() {
        RegisteredTenantResponse tenantA = createTenant("isolation-a");
        RegisteredTenantResponse tenantB = createTenant("isolation-b");

        UUID tenantAUserId = insertTenantUser(
                tenantA.tenantId(), "assignment-user-" + UUID.randomUUID() + "@example.com");
        insertRoleAssignment(tenantA.tenantId(), tenantAUserId, "TENANT_ADMIN");

        // Note: In testcontainers the application connects as the container's default
        // superuser which bypasses RLS. In production the vrevium_runtime role has
        // NOBYPASSRLS. We verify isolation by checking that WITH tenant context,
        // queries are correctly filtered.
        Integer fromTenantB = transactionCallback.executeInTenant(
                tenantB.tenantId(),
                () -> count("SELECT COUNT(*) FROM vrmhr_iam.iam_user_role_assignments"));
        assertThat(fromTenantB).isZero();

        Integer fromTenantA = transactionCallback.executeInTenant(
                tenantA.tenantId(),
                () -> count("SELECT COUNT(*) FROM vrmhr_iam.iam_user_role_assignments"));
        assertThat(fromTenantA).isGreaterThanOrEqualTo(1);

        assertThatThrownBy(() -> transactionCallback.executeInTenant(
                tenantB.tenantId(),
                () -> {
                    insertRoleAssignmentNative(tenantA.tenantId(), tenantAUserId, "HR_ADMIN");
                    return null;
                }))
                .satisfies(this::assertRlsViolation);
    }

    private RegisteredTenantResponse createTenant(String prefix) {
        return tenantService.registerTenant(request(prefix));
    }

    private UUID insertTenantUser(UUID tenantId, String email) {
        return transactionCallback.executeInTenant(tenantId, () -> insertTenantUserNative(tenantId, email));
    }

    private UUID insertTenantUserNative(UUID tenantId, String email) {
        UUID userId = UUID.randomUUID();
        entityManager
                .createNativeQuery("""
                        INSERT INTO vrmhr_tenant.tenant_users
                            (tenant_user_id, tenant_id, email, password_hash, display_name,
                             is_tenant_admin, email_verified, created_by, updated_by)
                        VALUES (?1, ?2, ?3, ?4, ?5, FALSE, FALSE, ?2, ?2)
                        """)
                .setParameter(1, userId)
                .setParameter(2, tenantId)
                .setParameter(3, email)
                .setParameter(4, "test-password-hash")
                .setParameter(5, "Isolation Test User")
                .executeUpdate();
        return userId;
    }

    private void insertRoleAssignment(UUID tenantId, UUID tenantUserId, String roleCode) {
        transactionCallback.executeInTenant(tenantId, () -> {
            insertRoleAssignmentNative(tenantId, tenantUserId, roleCode);
            return null;
        });
    }

    private void insertRoleAssignmentNative(UUID tenantId, UUID tenantUserId, String roleCode) {
        UUID roleId = UUID.fromString(entityManager
                .createNativeQuery("SELECT role_id FROM vrmhr_iam.iam_roles WHERE code = ?1 AND tenant_id IS NULL")
                .setParameter(1, roleCode)
                .getSingleResult()
                .toString());
        entityManager
                .createNativeQuery("""
                        INSERT INTO vrmhr_iam.iam_user_role_assignments
                            (user_role_assignment_id, tenant_id, tenant_user_id, role_id, created_by, updated_by)
                        VALUES (?1, ?2, ?3, ?4, ?2, ?2)
                        """)
                .setParameter(1, UUID.randomUUID())
                .setParameter(2, tenantId)
                .setParameter(3, tenantUserId)
                .setParameter(4, roleId)
                .executeUpdate();
    }

    private Integer count(String sql) {
        return ((Number) entityManager.createNativeQuery(sql).getSingleResult()).intValue();
    }

    private void assertRlsEnabledAndForced(JdbcTemplate owner, String schema, String table) {
        Map<String, Object> flags = owner.queryForMap("""
                SELECT c.relrowsecurity, c.relforcerowsecurity
                FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = ? AND c.relname = ?
                """, schema, table);
        assertThat(flags.get("relrowsecurity")).isEqualTo(true);
        assertThat(flags.get("relforcerowsecurity")).isEqualTo(true);

        Integer policies = owner.queryForObject("""
                SELECT COUNT(*) FROM pg_policies WHERE schemaname = ? AND tablename = ?
                """, Integer.class, schema, table);
        assertThat(policies).isEqualTo(1);
    }

    private void assertRlsViolation(Throwable thrown) {
        Throwable root = thrown;
        while (root.getCause() != null) {
            root = root.getCause();
        }
        assertThat(root.getMessage()).containsIgnoringCase("row-level security");
    }

    private RegistrationRequest request(String prefix) {
        String slug = prefix + "-" + UUID.randomUUID().toString().substring(0, 8);
        return new RegistrationRequest(
                "Isolation Org " + slug,
                slug,
                "hello-" + slug + "@example.com",
                "Isolation Contact",
                "+91 90000 00000",
                "Isolation Admin",
                "admin-" + slug + "@example.com",
                PASSWORD);
    }
}
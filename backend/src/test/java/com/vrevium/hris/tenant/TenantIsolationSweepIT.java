package com.vrevium.hris.tenant;

import com.vrevium.hris.support.AbstractPostgresIT;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Guards the Phase 9 invariant that every tenant-scoped table has RLS both
 * enabled and forced, and carries at least one policy. Adding a tenant table
 * without RLS fails this test.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class TenantIsolationSweepIT extends AbstractPostgresIT {

    @Container
    protected static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>(DockerImageName.parse("postgres:17"));

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        databaseProperties(registry, POSTGRES);
    }

    @Test
    void everyTenantScopedTableHasForcedRlsAndAPolicy() {
        JdbcTemplate owner = ownerJdbcTemplate(POSTGRES);
        List<Map<String, Object>> tables = owner.queryForList("""
                SELECT c.relname AS table_name,
                       n.nspname AS schema_name,
                       c.relrowsecurity AS rls_enabled,
                       c.relforcerowsecurity AS rls_forced
                FROM information_schema.columns col
                JOIN pg_namespace n ON n.nspname = col.table_schema
                JOIN pg_class c ON c.relname = col.table_name
                                AND c.relnamespace = n.oid
                WHERE col.column_name = 'tenant_id'
                  AND col.is_nullable = 'NO'
                  AND col.table_schema LIKE 'vrmhr\\_%'
                  -- The root tenant registry is keyed by tenant_id but is
                  -- accessed by the platform, not inside a tenant session.
                  AND NOT (n.nspname = 'vrmhr_tenant' AND c.relname = 'tenant_tenants')
                ORDER BY n.nspname, c.relname
                """);

        assertThat(tables).isNotEmpty();
        for (Map<String, Object> table : tables) {
            String schema = (String) table.get("schema_name");
            String name = (String) table.get("table_name");
            assertThat((Boolean) table.get("rls_enabled"))
                    .as("%s.%s must enable RLS", schema, name)
                    .isTrue();
            assertThat((Boolean) table.get("rls_forced"))
                    .as("%s.%s must force RLS", schema, name)
                    .isTrue();

            Long policies = owner.queryForObject(
                    "SELECT count(*) FROM pg_policies WHERE schemaname = ? AND tablename = ?",
                    Long.class, schema, name);
            assertThat(policies)
                    .as("%s.%s must define at least one policy", schema, name)
                    .isGreaterThan(0);
        }
    }
}

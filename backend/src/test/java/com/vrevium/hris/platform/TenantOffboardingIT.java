package com.vrevium.hris.platform;

import com.vrevium.hris.audit.Phase9ITSupport;
import com.vrevium.hris.auth.dto.LoginResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.JsonNode;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * GAP-M2-04: tenant offboarding with grace period, tenant-scoped export and
 * archive; permanent purge is disabled by default.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class TenantOffboardingIT extends Phase9ITSupport {

    @Container
    protected static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>(DockerImageName.parse("postgres:17"));

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        databaseProperties(registry, POSTGRES);
    }

    @Override
    protected PostgreSQLContainer<?> postgresContainer() {
        return POSTGRES;
    }

    @Value("${APP_PLATFORM_ADMIN_PASSWORD}")
    private String platformAdminPassword;

    @Test
    void offboardingSuspendsExportsArchivesAndKeepsPurgeDisabled() {
        String platformToken = platformAdminToken();
        Session closing = registerAndLogin("offboard-close");
        Session other = registerAndLogin("offboard-other");

        ResponseEntity<JsonNode> scheduled = exchange(
                HttpMethod.POST,
                "/api/v1/platform/tenants/" + closing.tenantId() + "/offboard",
                Map.of("reason", "Contract ended", "graceDays", 30),
                platformToken);
        assertThat(scheduled.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(scheduled.getBody().get("status").asString()).isEqualTo("SCHEDULED");
        String offboardingId = scheduled.getBody().get("offboardingId").asString();
        assertThat(offboardingId).isNotBlank();

        JdbcTemplate owner = ownerJdbcTemplate(POSTGRES);
        Integer tenantStatus = owner.queryForObject(
                "SELECT status FROM vrmhr_tenant.tenant_tenants WHERE tenant_id = ?",
                Integer.class, closing.tenantId());
        assertThat(tenantStatus).isEqualTo(2);

        // Suspended tenant login is blocked.
        ResponseEntity<JsonNode> login = restTemplate.exchange(
                "/api/v1/auth/login",
                HttpMethod.POST,
                new HttpEntity<>(Map.of("email", closing.email(), "password", PASSWORD),
                        jsonHeaders(null)),
                JsonNode.class);
        assertThat(login.getStatusCode().is2xxSuccessful()).isFalse();

        Integer scheduledAudit = owner.queryForObject("""
                SELECT count(*) FROM vrmhr_audit.audit_events
                WHERE tenant_id = ? AND action = 'TENANT_OFFBOARD_SCHEDULED'
                """, Integer.class, closing.tenantId());
        assertThat(scheduledAudit).isEqualTo(1);
        assertThat(exchange(HttpMethod.GET, "/api/v1/platform/audit/events", null,
                platformToken).getBody().toString())
                .contains("TENANT_OFFBOARD_SCHEDULED");

        // Platform export contains only the target tenant's data.
        ResponseEntity<JsonNode> exported = exchange(
                HttpMethod.GET,
                "/api/v1/platform/tenants/" + closing.tenantId() + "/export",
                null,
                platformToken);
        assertThat(exported.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(exported.getBody().get("sections").get("employees").toString())
                .contains(closing.email())
                .doesNotContain(other.email());
        Integer exportAudit = owner.queryForObject("""
                SELECT count(*) FROM vrmhr_audit.audit_events
                WHERE tenant_id = ? AND action = 'TENANT_EXPORT_REQUESTED'
                """, Integer.class, closing.tenantId());
        assertThat(exportAudit).isEqualTo(1);

        // Tenant admins cannot call platform endpoints, but can export their own tenant.
        ResponseEntity<JsonNode> denied = exchange(
                HttpMethod.GET,
                "/api/v1/platform/tenants/" + closing.tenantId() + "/export",
                null,
                other.token());
        assertThat(denied.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        ResponseEntity<JsonNode> ownExport = restTemplate.exchange(
                "/api/v1/tenant/export",
                HttpMethod.POST,
                new HttpEntity<>(jsonHeaders(other.token())),
                JsonNode.class);
        assertThat(ownExport.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(ownExport.getBody().get("sections").get("employees").toString())
                .contains(other.email())
                .doesNotContain(closing.email());
        assertThat(actions(auditEvents(other, "action=TENANT_EXPORT_REQUESTED&size=10")))
                .contains("TENANT_EXPORT_REQUESTED");

        // Archive is refused during the grace period.
        ResponseEntity<JsonNode> earlyArchive = exchange(
                HttpMethod.POST,
                "/api/v1/platform/tenants/" + closing.tenantId() + "/offboarding/archive",
                null,
                platformToken);
        assertThat(earlyArchive.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(earlyArchive.getBody().get("code").asString())
                .isEqualTo("OFFBOARDING_GRACE_ACTIVE");

        owner.update("""
                UPDATE vrmhr_tenant.tenant_offboarding_requests
                SET scheduled_archive_at = CURRENT_TIMESTAMP - INTERVAL '1 day'
                WHERE tenant_id = ? AND offboarding_id = ?::uuid
                """, closing.tenantId(), offboardingId);
        ResponseEntity<JsonNode> archived = exchange(
                HttpMethod.POST,
                "/api/v1/platform/tenants/" + closing.tenantId() + "/offboarding/archive",
                null,
                platformToken);
        assertThat(archived.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(archived.getBody().get("status").asString()).isEqualTo("ARCHIVED");
        assertThat(archived.getBody().get("archiveFileId").isNull()).isFalse();

        Integer archiveFiles = owner.queryForObject("""
                SELECT count(*) FROM vrmhr_sys.sys_files
                WHERE tenant_id = ? AND owner_type = 'TENANT_EXPORT' AND is_deleted = FALSE
                """, Integer.class, closing.tenantId());
        assertThat(archiveFiles).isEqualTo(1);
        assertThat(exchange(HttpMethod.GET, "/api/v1/platform/audit/events", null,
                platformToken).getBody().toString())
                .contains("TENANT_OFFBOARD_ARCHIVED");

        // Permanent purge is disabled by default and leaves the tenant intact.
        ResponseEntity<JsonNode> purge = exchange(
                HttpMethod.POST,
                "/api/v1/platform/tenants/" + closing.tenantId() + "/offboarding/purge",
                null,
                platformToken);
        assertThat(purge.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(purge.getBody().get("code").asString()).isEqualTo("PURGE_DISABLED");
        Boolean deleted = owner.queryForObject(
                "SELECT is_deleted FROM vrmhr_tenant.tenant_tenants WHERE tenant_id = ?",
                Boolean.class, closing.tenantId());
        assertThat(deleted).isFalse();

        // The other tenant is unaffected.
        Integer otherStatus = owner.queryForObject(
                "SELECT status FROM vrmhr_tenant.tenant_tenants WHERE tenant_id = ?",
                Integer.class, other.tenantId());
        assertThat(otherStatus).isEqualTo(1);
    }

    private String platformAdminToken() {
        ResponseEntity<LoginResponse> login = restTemplate.exchange(
                "/api/v1/auth/login",
                HttpMethod.POST,
                new HttpEntity<>(
                        Map.of("email", "platform.admin@vrevium.local",
                                "password", platformAdminPassword),
                        jsonHeaders(null)),
                LoginResponse.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        return login.getBody().accessToken();
    }

}

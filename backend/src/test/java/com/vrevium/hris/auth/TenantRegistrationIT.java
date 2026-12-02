package com.vrevium.hris.auth;

import com.vrevium.hris.auth.dto.TenantRegistrationRequest;
import com.vrevium.hris.auth.dto.TenantRegistrationResponse;
import com.vrevium.hris.support.AbstractPostgresIT;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.ParameterizedTypeReference;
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

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class TenantRegistrationIT extends AbstractPostgresIT {

    @Container
    protected static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>(DockerImageName.parse("postgres:17"));

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        databaseProperties(registry, POSTGRES);
    }

    private static final String PASSWORD = "StrongPass#2026";

    @Test
    void registrationCreatesTenantAdminAssignmentAndInitialHistory() {
        String slug = uniqueSlug("register");
        TenantRegistrationRequest request = request(slug, "admin-" + slug + "@example.com");

        ResponseEntity<TenantRegistrationResponse> response = restTemplate.exchange(
                "/api/v1/auth/register",
                HttpMethod.POST,
                new HttpEntity<>(request),
                TenantRegistrationResponse.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(response.getBody()).isNotNull();
        UUID tenantId = response.getBody().tenantId();
        assertThat(tenantId).isNotNull();
        assertThat(response.getBody().slug()).isEqualTo(slug);
        assertThat(response.getBody().tenantAdminEmail()).isEqualTo(request.adminEmail().toLowerCase());

        JdbcTemplate owner = ownerJdbcTemplate(POSTGRES);

        Map<String, Object> tenant = owner.queryForMap(
                "SELECT slug, status, is_active FROM vrmhr_tenant.tenant_tenants WHERE tenant_id = ?",
                tenantId);
        assertThat(tenant.get("slug")).isEqualTo(slug);
        assertThat(((Number) tenant.get("status")).shortValue()).isEqualTo((short) 1);
        assertThat(tenant.get("is_active")).isEqualTo(true);

        Map<String, Object> user = owner.queryForMap(
                "SELECT email, is_tenant_admin, email_verified, password_hash "
                        + "FROM vrmhr_tenant.tenant_users WHERE tenant_id = ?",
                tenantId);
        assertThat(user.get("email")).isEqualTo(request.adminEmail().toLowerCase());
        assertThat(user.get("is_tenant_admin")).isEqualTo(true);
        assertThat(user.get("email_verified")).isEqualTo(false);
        String passwordHash = user.get("password_hash").toString();
        assertThat(passwordHash).startsWith("$2");
        assertThat(passwordHash).hasSize(60);
        assertThat(passwordHash).isNotEqualTo(PASSWORD);

        Integer tenantAdminAssignments = owner.queryForObject(
                "SELECT COUNT(*) FROM vrmhr_iam.iam_user_role_assignments a "
                        + "JOIN vrmhr_iam.iam_roles r ON r.role_id = a.role_id "
                        + "WHERE a.tenant_id = ? AND r.code = 'TENANT_ADMIN' AND a.is_deleted = FALSE",
                Integer.class,
                tenantId);
        assertThat(tenantAdminAssignments).isEqualTo(1);

        Map<String, Object> history = owner.queryForMap(
                "SELECT from_status, to_status, changed_reason FROM vrmhr_tenant.tenant_status_history "
                        + "WHERE tenant_id = ?",
                tenantId);
        assertThat(history.get("from_status")).isNull();
        assertThat(((Number) history.get("to_status")).shortValue()).isEqualTo((short) 1);
        assertThat(history.get("changed_reason")).isEqualTo("Tenant registered");
    }

    @Test
    void duplicateSlugReturnsTenantSlugTaken() {
        String slug = uniqueSlug("duplicate");
        assertThat(register(slug, "first-" + slug + "@example.com").getStatusCode())
                .isEqualTo(HttpStatus.CREATED);

        ResponseEntity<Map<String, String>> duplicate = restTemplate.exchange(
                "/api/v1/auth/register",
                HttpMethod.POST,
                new HttpEntity<>(request(slug, "second-" + slug + "@example.com")),
                new ParameterizedTypeReference<>() {
                });

        assertThat(duplicate.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(duplicate.getBody()).containsEntry("code", "TENANT_SLUG_TAKEN");
    }

    @Test
    void weakPasswordReturnsValidationError() {
        String slug = uniqueSlug("weak");
        TenantRegistrationRequest request = new TenantRegistrationRequest(
                "Weak Password Ltd",
                slug,
                "hello-" + slug + "@example.com",
                "Weak Person",
                "+91 90000 00000",
                "Weak Person",
                "weak-" + slug + "@example.com",
                "weakpassword");

        ResponseEntity<Map<String, String>> response = restTemplate.exchange(
                "/api/v1/auth/register",
                HttpMethod.POST,
                new HttpEntity<>(request),
                new ParameterizedTypeReference<>() {
                });

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).containsEntry("code", "VALIDATION_ERROR");
        assertThat(response.getBody().get("message")).contains("adminPassword");
    }

    private ResponseEntity<TenantRegistrationResponse> register(String slug, String adminEmail) {
        return restTemplate.exchange(
                "/api/v1/auth/register",
                HttpMethod.POST,
                new HttpEntity<>(request(slug, adminEmail)),
                TenantRegistrationResponse.class);
    }

    private TenantRegistrationRequest request(String slug, String adminEmail) {
        return new TenantRegistrationRequest(
                "Integration Organization " + slug,
                slug,
                "hello-" + slug + "@example.com",
                "Integration Contact",
                "+91 90000 00000",
                "Integration Admin",
                adminEmail,
                PASSWORD);
    }

    private String uniqueSlug(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8);
    }
}
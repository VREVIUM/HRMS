package com.vrevium.hris.audit;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class AuditAccessGuardIT extends Phase9ITSupport {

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

    @Test
    void employeeWithoutPermissionCannotReadTenantAudit() {
        Session admin = registerAndLogin("audit-guard-employee");
        Session employee = createTenantUserWithRole(
                POSTGRES, admin,
                "audit-guard-employee-" + admin.slug() + "@example.com",
                "EMPLOYEE", "Eve", "Employee");

        assertThat(exchange(HttpMethod.GET, "/api/v1/audit/events", null, employee.token())
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void unauthenticatedRequestIsRejected() {
        ResponseEntity<JsonNode> response = exchange(
                HttpMethod.GET, "/api/v1/audit/events", null, null);
        assertThat(response.getStatusCode().is4xxClientError()).isTrue();
    }

    @Test
    void tenantAdministratorCannotReadPlatformAudit() {
        Session admin = registerAndLogin("audit-guard-platform");

        assertThat(exchange(
                HttpMethod.GET, "/api/v1/platform/audit/events", null, admin.token())
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void platformAdministratorReadsOnlyPlatformAudit() {
        Session platform = platformSession();

        JsonNode page = platformAuditEvents(platform);
        for (JsonNode event : page.get("content")) {
            assertThat(event.get("tenantId").isNull()).isTrue();
        }

        ResponseEntity<JsonNode> tenantView = exchange(
                HttpMethod.GET, "/api/v1/audit/events", null, platform.token());
        assertThat(tenantView.getStatusCode().is4xxClientError()).isTrue();
    }

    @Test
    void tenantAdministratorSeesOnlyOwnTenantEvents() {
        Session first = registerAndLogin("audit-guard-a");
        Session second = registerAndLogin("audit-guard-b");
        createEmployee(first, "audit-a-" + first.slug() + "@example.com", "Ann", "First");
        createEmployee(second, "audit-b-" + second.slug() + "@example.com", "Bob", "Second");

        JsonNode firstPage = auditEvents(first, "size=100");
        assertThat(firstPage.get("totalElements").asLong()).isGreaterThan(0);
        for (JsonNode event : firstPage.get("content")) {
            assertThat(event.get("tenantId").asText())
                    .isEqualTo(first.tenantId().toString());
        }

        JsonNode secondPage = auditEvents(second, "size=100");
        for (JsonNode event : secondPage.get("content")) {
            assertThat(event.get("tenantId").asText())
                    .isEqualTo(second.tenantId().toString());
        }
    }
}

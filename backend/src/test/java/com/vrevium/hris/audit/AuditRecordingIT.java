package com.vrevium.hris.audit;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class AuditRecordingIT extends Phase9ITSupport {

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
    void businessWritesRecordAuditEventsInTheSameTransaction() {
        Session admin = registerAndLogin("audit-record");
        String email = "audit-employee-" + admin.slug() + "@example.com";
        String employeeId = createEmployee(admin, email, "Ada", "Audit");

        JsonNode page = auditEvents(
                admin, "action=EMPLOYEE_CREATED&entityType=EMPLOYEE&entityId=" + employeeId);
        assertThat(page.get("totalElements").asLong()).isEqualTo(1);

        JsonNode event = page.get("content").get(0);
        assertThat(event.get("action").asText()).isEqualTo("EMPLOYEE_CREATED");
        assertThat(event.get("tenantId").asText()).isEqualTo(admin.tenantId().toString());
        assertThat(event.get("actorType").asText()).isEqualTo("USER");
        assertThat(event.get("actorUserId").isNull()).isFalse();
        assertThat(event.get("requestId").asText()).isNotBlank();
        assertThat(event.get("entityId").asText()).isEqualTo(employeeId);
        assertThat(event.get("occurredAt").asText()).isNotBlank();

        JsonNode metadata = event.get("safeMetadata");
        assertThat(metadata.get("employeeCode").asText()).isNotBlank();
        assertThat(metadata.has("firstName")).isFalse();
        assertThat(metadata.has("lastName")).isFalse();
        assertThat(metadata.has("officialEmail")).isFalse();
        assertThat(event.toString()).doesNotContain(email);

        updateEmploymentStatus(admin, employeeId, "INACTIVE");

        JsonNode deactivated = auditEvents(admin,
                "action=EMPLOYEE_DEACTIVATED&entityId=" + employeeId).get("content").get(0);
        assertThat(deactivated.get("safeMetadata").get("employmentStatus").asText())
                .isEqualTo("INACTIVE");
    }

    @Test
    void tenantRegistrationWritesSystemAuditEvent() {
        Session admin = registerAndLogin("audit-registration");

        JsonNode page = auditEvents(admin, "action=TENANT_CREATED");
        assertThat(page.get("totalElements").asLong()).isEqualTo(1);
        JsonNode event = page.get("content").get(0);
        assertThat(event.get("actorType").asText()).isEqualTo("SYSTEM");
        assertThat(event.get("actorUserId").isNull()).isTrue();
        assertThat(event.get("entityId").asText()).isEqualTo(admin.tenantId().toString());
    }

    @Test
    void auditRowsAreAppendOnly() {
        Session admin = registerAndLogin("audit-append");
        createEmployee(admin, "audit-append-" + admin.slug() + "@example.com", "Abe", "Only");

        JdbcTemplate owner = ownerJdbcTemplate(POSTGRES);
        String auditId = owner.queryForObject(
                "SELECT audit_id FROM vrmhr_audit.audit_events LIMIT 1", String.class);

        assertThatThrownBy(() -> owner.update(
                "UPDATE vrmhr_audit.audit_events SET action = 'EMPLOYEE_UPDATED' WHERE audit_id = ?::uuid",
                auditId))
                .hasMessageContaining("append-only");
        assertThatThrownBy(() -> owner.update(
                "DELETE FROM vrmhr_audit.audit_events WHERE audit_id = ?::uuid", auditId))
                .hasMessageContaining("append-only");
    }

    @Test
    void eventsAreReturnedNewestFirst() {
        Session admin = registerAndLogin("audit-order");
        String employeeId = createEmployee(
                admin, "audit-order-" + admin.slug() + "@example.com", "Ola", "Order");
        updateEmploymentStatus(admin, employeeId, "INACTIVE");

        JsonNode page = auditEvents(admin, "entityId=" + employeeId + "&size=20");
        JsonNode content = page.get("content");
        assertThat(content.size()).isEqualTo(2);
        for (int index = 1; index < content.size(); index++) {
            assertThat(content.get(index - 1).get("occurredAt").asText())
                    .isGreaterThanOrEqualTo(content.get(index).get("occurredAt").asText());
        }
    }
}

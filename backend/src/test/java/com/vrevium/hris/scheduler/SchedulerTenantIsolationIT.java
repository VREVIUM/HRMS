package com.vrevium.hris.scheduler;

import com.fasterxml.jackson.databind.JsonNode;
import com.vrevium.hris.audit.Phase9ITSupport;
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

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class SchedulerTenantIsolationIT extends Phase9ITSupport {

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
    void manualTriggerRunsOnlyForTheCallersTenant() {
        Session first = registerAndLogin("job-isolation-a");
        Session second = registerAndLogin("job-isolation-b");
        String firstEmployee = createEmployee(
                first, "job-iso-a-" + first.slug() + "@example.com", "Ann", "Iso");
        String secondEmployee = createEmployee(
                second, "job-iso-b-" + second.slug() + "@example.com", "Bob", "Iso");

        JsonNode result = triggerJob(first, "AUTO_ABSENT_MARKER");
        assertThat(result.get("tenantId").asText()).isEqualTo(first.tenantId().toString());
        assertThat(result.get("status").asText()).isEqualTo("COMPLETED");

        JdbcTemplate owner = ownerJdbcTemplate(POSTGRES);
        long firstAbsent = absentCount(owner, first.tenantId(), firstEmployee);
        long secondAbsent = absentCount(owner, second.tenantId(), secondEmployee);
        assertThat(firstAbsent).isGreaterThan(0);
        assertThat(secondAbsent).isZero();

        long firstRuns = jobRunCount(owner, first.tenantId());
        long secondRuns = jobRunCount(owner, second.tenantId());
        assertThat(firstRuns).isEqualTo(1);
        assertThat(secondRuns).isZero();
    }

    private long absentCount(JdbcTemplate owner, Object tenantId, String employeeId) {
        return owner.queryForObject("""
                SELECT count(*) FROM vrmhr_att.att_records
                WHERE tenant_id = ?::uuid AND employee_id = ?::uuid
                  AND attendance_status = 'ABSENT' AND is_active = TRUE
                """, Long.class, tenantId, employeeId);
    }

    private long jobRunCount(JdbcTemplate owner, Object tenantId) {
        return owner.queryForObject(
                "SELECT count(*) FROM vrmhr_sys.sys_job_runs WHERE tenant_id = ?::uuid",
                Long.class, tenantId);
    }
}

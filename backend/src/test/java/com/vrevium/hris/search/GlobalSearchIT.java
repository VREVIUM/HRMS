package com.vrevium.hris.search;

import com.vrevium.hris.lev.LeaveITSupport;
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
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * GAP-M8-05: permission-scoped global search across employees and requests.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class GlobalSearchIT extends LeaveITSupport {

    @Container
    protected static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>(DockerImageName.parse("postgres:17"));

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        databaseProperties(registry, POSTGRES);
    }

    @Test
    void returnsPermittedEmployeesAndRequestsAndDeniesOthers() {
        Session admin = registerAndLogin("globalsearch");
        String managerEmail = "manager-" + admin.slug() + "@example.com";
        Session manager = createTenantUserWithRole(
                POSTGRES, admin, managerEmail, "MANAGER", "Mona", "Manager");
        String managerEmployeeId = findEmployeeId(admin, managerEmail);
        String reportEmail = "ravi-" + admin.slug() + "@example.com";
        Session report = createTenantUserWithRole(
                POSTGRES, admin, reportEmail, "EMPLOYEE", "Ravi", "Report",
                managerEmployeeId);
        String otherEmail = "omar-" + admin.slug() + "@example.com";
        Session other = createTenantUserWithRole(
                POSTGRES, admin, otherEmail, "EMPLOYEE", "Omar", "Other");

        JsonNode type = createLeaveType(admin, "CL", "Casual Leave", true);
        String leaveTypeId = type.get("leaveTypeId").asString();
        createLeavePolicy(admin, leaveTypeId, new BigDecimal("12.00"), true, null, null);
        LocalDate day = nextWorkingDay();
        assertThat(applyLeave(report, leaveTypeId, day, day, false, null, "Ravi leave")
                .getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(applyLeave(other, leaveTypeId, day, day, false, null, "Omar leave")
                .getStatusCode()).isEqualTo(HttpStatus.CREATED);

        // Tenant admin finds the permitted employee and leave requests by name.
        ResponseEntity<JsonNode> adminSearch = exchange(HttpMethod.GET,
                "/api/v1/search?q=Ravi", null, admin.token());
        assertThat(adminSearch.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode adminResults = adminSearch.getBody().get("results");
        assertThat(adminResults.valueStream().anyMatch(item ->
                "EMPLOYEE".equals(item.get("type").asString())
                        && item.get("title").asString().contains("Ravi"))).isTrue();
        assertThat(adminResults.valueStream().anyMatch(item ->
                "LEAVE".equals(item.get("type").asString())
                        && "/dashboard/leave/approvals".equals(
                                item.get("deepLink").asString()))).isTrue();

        // Manager sees the report's leave request but not the other employee's.
        ResponseEntity<JsonNode> managerSearch = exchange(HttpMethod.GET,
                "/api/v1/search?q=leave", null, manager.token());
        assertThat(managerSearch.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode managerResults = managerSearch.getBody().get("results");
        assertThat(managerResults.valueStream().anyMatch(item ->
                "LEAVE".equals(item.get("type").asString())
                        && item.get("title").asString().contains("Ravi"))).isTrue();
        assertThat(managerResults.valueStream().noneMatch(item ->
                item.get("title").asString().contains("Omar"))).isTrue();

        // Employee cannot see another employee or their request.
        ResponseEntity<JsonNode> employeeSearch = exchange(HttpMethod.GET,
                "/api/v1/search?q=Omar", null, report.token());
        assertThat(employeeSearch.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode employeeResults = employeeSearch.getBody().get("results");
        assertThat(employeeResults.valueStream().noneMatch(item ->
                item.get("title").asString().contains("Omar"))).isTrue();
        ResponseEntity<JsonNode> employeeOwn = exchange(HttpMethod.GET,
                "/api/v1/search?q=Ravi", null, report.token());
        assertThat(employeeOwn.getBody().get("results").size()).isGreaterThan(0);

        // Another tenant gets zero results, and the query cap is enforced.
        Session otherTenant = registerAndLogin("globalsearch-other");
        ResponseEntity<JsonNode> crossTenant = exchange(HttpMethod.GET,
                "/api/v1/search?q=Ravi", null, otherTenant.token());
        assertThat(crossTenant.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(crossTenant.getBody().get("results").size()).isZero();
        ResponseEntity<JsonNode> tooLong = exchange(HttpMethod.GET,
                "/api/v1/search?q=" + "a".repeat(101), null, admin.token());
        assertThat(tooLong.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(tooLong.getBody().get("code").asString())
                .isEqualTo("SEARCH_QUERY_TOO_LONG");
    }
}

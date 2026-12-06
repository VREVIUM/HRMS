package com.vrevium.hris.lev;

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

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class LeaveApprovalIT extends LeaveITSupport {

    @Container
    protected static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>(DockerImageName.parse("postgres:17"));

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        databaseProperties(registry, POSTGRES);
    }

    private ResponseEntity<JsonNode> requestDetail(Session session, String requestId) {
        return exchange(
                HttpMethod.GET,
                "/api/v1/leave/requests/" + requestId,
                null,
                session.token());
    }

    private void updatePolicyEntitlement(
            Session admin, String leaveTypeId, BigDecimal entitlement) {
        ResponseEntity<JsonNode> policies = exchange(
                HttpMethod.GET,
                "/api/v1/leave/policies?leaveTypeId=" + leaveTypeId,
                null,
                admin.token());
        assertThat(policies.getStatusCode()).isEqualTo(HttpStatus.OK);
        String policyId = policies.getBody().get(0).get("leavePolicyId").asText();

        Map<String, Object> body = new HashMap<>();
        body.put("leaveTypeId", leaveTypeId);
        body.put("annualEntitlementDays", entitlement);
        body.put("accrualFrequency", "NONE");
        body.put("carryForwardEnabled", false);
        body.put("halfDayAllowed", true);
        body.put("allowsNegativeBalance", false);
        body.put("requiresManagerApproval", true);
        body.put("requiresHrFinalApproval", false);
        body.put("effectiveFrom", LocalDate.now().minusYears(1).toString());
        body.put("active", true);
        ResponseEntity<JsonNode> updated = exchange(
                HttpMethod.PUT,
                "/api/v1/leave/policies/" + policyId,
                body,
                admin.token());
        assertThat(updated.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void managerApprovalDeductsBalanceAndMarksAttendance() {
        Scenario scenario = setupTeamScenario(POSTGRES, "appr-manager", true);
        LocalDate monday = nextWorkingDay();
        LocalDate tuesday = monday.plusDays(1);
        ResponseEntity<JsonNode> applied = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                monday,
                tuesday,
                false,
                null,
                "Family function");
        assertThat(applied.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String requestId = requestId(applied);

        ResponseEntity<JsonNode> approved = approveLeave(
                scenario.manager(), requestId, "Approved by manager");

        assertThat(approved.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(approved.getBody().get("request").get("status").asText())
                .isEqualTo("APPROVED");
        String managerUserId = ownerJdbcTemplate(POSTGRES).queryForObject("""
                SELECT tenant_user_id::text FROM vrmhr_tenant.tenant_users
                WHERE tenant_id = ? AND email = ?
                """, String.class, scenario.admin().tenantId(), scenario.manager().email());
        assertThat(approved.getBody().get("request").get("reviewedBy").asText())
                .isEqualTo(managerUserId);
        assertThat(approved.getBody().get("approvals")).hasSize(1);
        assertThat(approved.getBody().get("approvals").get(0).get("action").asText())
                .isEqualTo("APPROVED");

        Map<String, Object> balance = findBalance(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                scenario.leaveTypeId(),
                monday.getYear());
        assertThat((BigDecimal) balance.get("used_days"))
                .isEqualByComparingTo(new BigDecimal("2.00"));
        assertThat((BigDecimal) balance.get("balance_days"))
                .isEqualByComparingTo(new BigDecimal("10.00"));

        List<Map<String, Object>> ledger = ledgerRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                scenario.leaveTypeId(),
                monday.getYear());
        assertThat(ledger.stream().map(row -> row.get("entry_type")))
                .containsExactlyInAnyOrder("OPENING", "DEDUCTION");
        Map<String, Object> deduction = ledger.stream()
                .filter(row -> "DEDUCTION".equals(row.get("entry_type")))
                .findFirst()
                .orElseThrow();
        assertThat((BigDecimal) deduction.get("amount_days"))
                .isEqualByComparingTo(new BigDecimal("-2.00"));
        assertThat(deduction.get("reference_id").toString()).isEqualTo(requestId);

        List<Map<String, Object>> attendance = attendanceRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                monday,
                tuesday);
        assertThat(attendance).hasSize(2);
        assertThat(attendance).allSatisfy(row -> {
            assertThat(row.get("attendance_status")).isEqualTo("ON_LEAVE");
            assertThat(row.get("check_in_at")).isNull();
            assertThat(row.get("check_out_at")).isNull();
        });
        assertThat(attendanceHistoryTypes(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                monday,
                tuesday)).containsOnly("LEAVE_APPROVED");
    }

    @Test
    void selfApprovalIsForbiddenByDefault() {
        Scenario scenario = setupTeamScenario(POSTGRES, "appr-self", true);
        LocalDate day = nextWorkingDay();
        ResponseEntity<JsonNode> applied = applyLeave(
                scenario.manager(),
                scenario.leaveTypeId(),
                day,
                day,
                false,
                null,
                "Manager own leave");
        assertThat(applied.getStatusCode()).isEqualTo(HttpStatus.CREATED);

        ResponseEntity<JsonNode> approved = approveLeave(
                scenario.manager(), requestId(applied), "Self approval");

        assertThat(approved.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(approved.getBody().get("code").asText())
                .isEqualTo("LEAVE_SELF_APPROVAL_FORBIDDEN");
    }

    @Test
    void tenantAdminCanApproveWithoutManager() {
        Scenario scenario = setupScenario(POSTGRES, "appr-admin", true);
        LocalDate day = nextWorkingDay();
        ResponseEntity<JsonNode> applied = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                day,
                day,
                false,
                null,
                "No manager assigned");
        assertThat(applied.getStatusCode()).isEqualTo(HttpStatus.CREATED);

        ResponseEntity<JsonNode> approved = approveLeave(
                scenario.admin(), requestId(applied), "HR fallback");

        assertThat(approved.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(approved.getBody().get("request").get("status").asText())
                .isEqualTo("APPROVED");
        assertThat(attendanceRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                day,
                day)).hasSize(1);
    }

    @Test
    void employeeCannotApproveAndManagerCannotApproveNonReport() {
        Scenario scenario = setupTeamScenario(POSTGRES, "appr-scope", true);
        LocalDate day = nextWorkingDay();
        ResponseEntity<JsonNode> applied = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                day,
                day,
                false,
                null,
                "Scoped approval");
        assertThat(applied.getStatusCode()).isEqualTo(HttpStatus.CREATED);

        ResponseEntity<JsonNode> byEmployee = approveLeave(
                scenario.employee(), requestId(applied), "Not allowed");
        assertThat(byEmployee.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        String outsiderEmail = "outsider-" + scenario.admin().slug() + "@example.com";
        Session outsider = createTenantUserWithRole(
                POSTGRES,
                scenario.admin(),
                outsiderEmail,
                "EMPLOYEE",
                "Olive",
                "Outsider");
        ResponseEntity<JsonNode> outsiderLeave = applyLeave(
                outsider,
                scenario.leaveTypeId(),
                day.plusDays(7),
                day.plusDays(7),
                false,
                null,
                "Outsider leave");
        assertThat(outsiderLeave.getStatusCode()).isEqualTo(HttpStatus.CREATED);

        ResponseEntity<JsonNode> byManager = approveLeave(
                scenario.manager(), requestId(outsiderLeave), "Not my report");
        assertThat(byManager.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    void rejectionLeavesBalanceAndAttendanceUnchanged() {
        Scenario scenario = setupTeamScenario(POSTGRES, "appr-reject", true);
        LocalDate day = nextWorkingDay();
        ResponseEntity<JsonNode> applied = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                day,
                day,
                false,
                null,
                "Rejected request");
        String requestId = requestId(applied);

        ResponseEntity<JsonNode> rejected = rejectLeave(
                scenario.manager(), requestId, "Insufficient coverage");

        assertThat(rejected.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(rejected.getBody().get("request").get("status").asText())
                .isEqualTo("REJECTED");
        assertThat(rejected.getBody().get("approvals").get(0).get("action").asText())
                .isEqualTo("REJECTED");
        assertThat(ledgerRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                scenario.leaveTypeId(),
                day.getYear())).isEmpty();
        assertThat(attendanceRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                day,
                day)).isEmpty();
    }

    @Test
    void employeeCancelsPendingButNotApprovedRequest() {
        Scenario scenario = setupTeamScenario(POSTGRES, "appr-cancel", true);
        LocalDate day = nextWorkingDay();
        ResponseEntity<JsonNode> pending = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                day,
                day,
                false,
                null,
                "Cancel pending");
        ResponseEntity<JsonNode> cancelled = cancelLeave(
                scenario.employee(), requestId(pending), "Plans changed");

        assertThat(cancelled.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(cancelled.getBody().get("request").get("status").asText())
                .isEqualTo("CANCELLED");
        assertThat(cancelled.getBody().get("approvals").get(0).get("action").asText())
                .isEqualTo("CANCELLED");

        ResponseEntity<JsonNode> approvedRequest = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                day.plusDays(7),
                day.plusDays(7),
                false,
                null,
                "Approved then cancel");
        assertThat(approveLeave(
                scenario.manager(),
                requestId(approvedRequest),
                "Approved").getStatusCode()).isEqualTo(HttpStatus.OK);

        ResponseEntity<JsonNode> cancelApproved = cancelLeave(
                scenario.employee(),
                requestId(approvedRequest),
                "Too late");
        assertThat(cancelApproved.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(cancelApproved.getBody().get("code").asText())
                .isEqualTo("LEAVE_REQUEST_NOT_PENDING");
    }

    @Test
    void approvingTwiceIsRejected() {
        Scenario scenario = setupTeamScenario(POSTGRES, "appr-twice", true);
        LocalDate day = nextWorkingDay();
        ResponseEntity<JsonNode> applied = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                day,
                day,
                false,
                null,
                "Double approval");
        String requestId = requestId(applied);
        assertThat(approveLeave(
                scenario.manager(), requestId, "First").getStatusCode())
                .isEqualTo(HttpStatus.OK);

        ResponseEntity<JsonNode> second = approveLeave(
                scenario.manager(), requestId, "Second");

        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(second.getBody().get("code").asText())
                .isEqualTo("LEAVE_REQUEST_NOT_PENDING");
        assertThat(ledgerRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                scenario.leaveTypeId(),
                day.getYear())).hasSize(2);
    }

    @Test
    void insufficientBalanceBlocksApproval() {
        Scenario scenario = setupTeamScenario(POSTGRES, "appr-balance", true);
        LocalDate day = nextWorkingDay();
        ResponseEntity<JsonNode> applied = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                day,
                day,
                false,
                null,
                "Needs two days");
        updatePolicyEntitlement(
                scenario.admin(), scenario.leaveTypeId(), new BigDecimal("0.50"));

        ResponseEntity<JsonNode> approved = approveLeave(
                scenario.manager(), requestId(applied), "Not enough balance");

        assertThat(approved.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(approved.getBody().get("code").asText())
                .isEqualTo("LEAVE_INSUFFICIENT_BALANCE");
        assertThat(ledgerRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                scenario.leaveTypeId(),
                day.getYear())).isEmpty();
        assertThat(attendanceRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                day,
                day)).isEmpty();
        assertThat(requestDetail(scenario.employee(), requestId(applied))
                .getBody().get("request").get("status").asText())
                .isEqualTo("PENDING");
    }

    @Test
    void lockedPeriodBlocksApprovalWithoutDeduction() {
        Scenario scenario = setupTeamScenario(POSTGRES, "appr-lock", true);
        LocalDate day = nextWorkingDay();
        ResponseEntity<JsonNode> applied = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                day,
                day,
                false,
                null,
                "Locked at approval");
        assertThat(lockAttendancePeriod(scenario.admin(), day).getStatusCode())
                .isEqualTo(HttpStatus.CREATED);

        ResponseEntity<JsonNode> approved = approveLeave(
                scenario.manager(), requestId(applied), "After lock");

        assertThat(approved.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(approved.getBody().get("code").asText())
                .isEqualTo("ATTENDANCE_PERIOD_LOCKED");
        assertThat(ledgerRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                scenario.leaveTypeId(),
                day.getYear())).isEmpty();
        assertThat(attendanceRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                day,
                day)).isEmpty();
    }

    @Test
    void presenceStampBlocksApproval() {
        Scenario scenario = setupTeamScenario(POSTGRES, "appr-stamp", true);
        LocalDate day = nextWorkingDay();
        ResponseEntity<JsonNode> applied = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                day,
                day,
                false,
                null,
                "Stamp after apply");
        insertAttendanceStamp(
                POSTGRES, scenario.admin().tenantId(), scenario.employeeId(), day);

        ResponseEntity<JsonNode> approved = approveLeave(
                scenario.manager(), requestId(applied), "Conflict");

        assertThat(approved.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(approved.getBody().get("code").asText())
                .isEqualTo("LEAVE_ATTENDANCE_CONFLICT");
        assertThat(ledgerRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                scenario.leaveTypeId(),
                day.getYear())).isEmpty();
    }

    @Test
    void approvalConvertsNonPresenceAttendanceRow() {
        Scenario scenario = setupTeamScenario(POSTGRES, "appr-convert", true);
        LocalDate day = nextWorkingDay();
        ResponseEntity<JsonNode> applied = applyLeave(
                scenario.employee(),
                scenario.leaveTypeId(),
                day,
                day,
                false,
                null,
                "Absent row");
        insertAttendanceStatus(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                day,
                "ABSENT");

        ResponseEntity<JsonNode> approved = approveLeave(
                scenario.manager(), requestId(applied), "Convert absent");

        assertThat(approved.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<Map<String, Object>> rows = attendanceRows(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                day,
                day);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).get("attendance_status")).isEqualTo("ON_LEAVE");
        assertThat(rows.get(0).get("check_in_at")).isNull();
        assertThat(rows.get(0).get("check_out_at")).isNull();
        assertThat(attendanceHistoryTypes(
                POSTGRES,
                scenario.admin().tenantId(),
                scenario.employeeId(),
                day,
                day)).containsExactly("LEAVE_APPROVED");
    }
}

package com.vrevium.hris.shift;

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

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class ShiftCrudIT extends ShiftITSupport {

    @Container
    protected static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>(DockerImageName.parse("postgres:17"));

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        databaseProperties(registry, POSTGRES);
    }

    @Test
    void createListUpdateDeactivateAndDeleteShift() {
        Session session = registerAndLogin("shift-crud");

        JsonNode created = createShift(
                session, "GEN", "General Shift", "09:00:00", "18:00:00", List.of(1, 2, 3, 4, 5));
        String shiftId = created.get("shiftId").asText();
        assertThat(created.get("isOvernight").asBoolean()).isFalse();
        assertThat(LocalTime.parse(created.get("startTime").asText()))
                .isEqualTo(LocalTime.of(9, 0));
        assertThat(LocalTime.parse(created.get("endTime").asText()))
                .isEqualTo(LocalTime.of(18, 0));
        assertThat(created.get("workingDays").toString()).isEqualTo("[1,2,3,4,5]");
        assertThat(created.get("workingDaysSummary").asText())
                .isEqualTo("Mon, Tue, Wed, Thu, Fri");
        assertThat(created.get("weeklyOffSummary").asText()).isEqualTo("Sat, Sun");

        ResponseEntity<JsonNode> list = exchange(
                HttpMethod.GET, "/api/v1/shifts?q=general", null, session.token());
        assertThat(list.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(list.getBody().get("totalElements").asInt()).isEqualTo(1);
        assertThat(list.getBody().get("content").get(0).get("shiftId").asText())
                .isEqualTo(shiftId);

        ResponseEntity<JsonNode> detail = exchange(
                HttpMethod.GET, "/api/v1/shifts/" + shiftId, null, session.token());
        assertThat(detail.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(detail.getBody().get("shiftName").asText()).isEqualTo("General Shift");

        ResponseEntity<JsonNode> updated = exchange(
                HttpMethod.PUT,
                "/api/v1/shifts/" + shiftId,
                shiftRequest(
                        "GEN", "General Shift Updated", "08:30:00", "17:30:00",
                        List.of(1, 3, 5)),
                session.token());
        assertThat(updated.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(updated.getBody().get("shiftName").asText())
                .isEqualTo("General Shift Updated");
        assertThat(updated.getBody().get("workingDays").toString()).isEqualTo("[1,3,5]");
        assertThat(updated.getBody().get("weeklyOffSummary").asText())
                .isEqualTo("Tue, Thu, Sat, Sun");

        ResponseEntity<JsonNode> deactivated = exchange(
                HttpMethod.PATCH,
                "/api/v1/shifts/" + shiftId + "/status",
                Map.of("status", "INACTIVE"),
                session.token());
        assertThat(deactivated.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(deactivated.getBody().get("active").asBoolean()).isFalse();

        ResponseEntity<JsonNode> activeOnly = exchange(
                HttpMethod.GET, "/api/v1/shifts?active=true", null, session.token());
        assertThat(activeOnly.getBody().get("totalElements").asInt()).isZero();
        ResponseEntity<JsonNode> inactiveOnly = exchange(
                HttpMethod.GET, "/api/v1/shifts?active=false", null, session.token());
        assertThat(inactiveOnly.getBody().get("totalElements").asInt()).isEqualTo(1);

        ResponseEntity<JsonNode> deleted = exchange(
                HttpMethod.DELETE, "/api/v1/shifts/" + shiftId, null, session.token());
        assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);

        ResponseEntity<JsonNode> afterDelete = exchange(
                HttpMethod.GET, "/api/v1/shifts/" + shiftId, null, session.token());
        assertThat(afterDelete.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void rejectsDuplicateCodeInvalidWorkingDaysAndEqualTimes() {
        Session session = registerAndLogin("shift-invalid");
        createShift(session, "GEN", "General Shift", "09:00:00", "18:00:00", List.of(1, 2, 3));

        ResponseEntity<JsonNode> duplicate = exchange(
                HttpMethod.POST,
                "/api/v1/shifts",
                shiftRequest("gen", "Duplicate", "09:00:00", "18:00:00", List.of(1)),
                session.token());
        assertThat(duplicate.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(duplicate.getBody().get("code").asText()).isEqualTo("CODE_ALREADY_EXISTS");

        ResponseEntity<JsonNode> noDays = exchange(
                HttpMethod.POST,
                "/api/v1/shifts",
                shiftRequest("NODAYS", "No Days", "09:00:00", "18:00:00", List.of()),
                session.token());
        assertThat(noDays.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(noDays.getBody().get("code").asText()).isEqualTo("VALIDATION_ERROR");

        ResponseEntity<JsonNode> duplicateDays = exchange(
                HttpMethod.POST,
                "/api/v1/shifts",
                shiftRequest("DUPS", "Duplicate Days", "09:00:00", "18:00:00", List.of(1, 1)),
                session.token());
        assertThat(duplicateDays.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(duplicateDays.getBody().get("code").asText()).isEqualTo("VALIDATION_ERROR");

        ResponseEntity<JsonNode> equalTimes = exchange(
                HttpMethod.POST,
                "/api/v1/shifts",
                shiftRequest("ZERO", "Zero Length", "09:00:00", "09:00:00", List.of(1)),
                session.token());
        assertThat(equalTimes.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(equalTimes.getBody().get("code").asText()).isEqualTo("VALIDATION_ERROR");
    }

    @Test
    void shiftEditsPreserveAssignmentHistoryAndBlockDelete() {
        Session session = registerAndLogin("shift-history");
        String employeeId = createEmployee(session, session.email(), "History", "Employee");
        JsonNode shift = createShift(
                session, "GEN", "General Shift", "09:00:00", "18:00:00", List.of(1, 2, 3, 4, 5));
        String shiftId = shift.get("shiftId").asText();
        LocalDate effectiveFrom = LocalDate.now().minusDays(5);

        ResponseEntity<JsonNode> assigned = assign(
                session, employeeId, shiftId, effectiveFrom, null, "Initial assignment");
        assertThat(assigned.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String assignmentId = assigned.getBody().get("shiftAssignmentId").asText();
        assertThat(assigned.getBody().get("shiftName").asText()).isEqualTo("General Shift");

        ResponseEntity<JsonNode> updated = exchange(
                HttpMethod.PUT,
                "/api/v1/shifts/" + shiftId,
                shiftRequest(
                        "GEN", "Renamed Shift", "10:00:00", "19:00:00", List.of(2, 3, 4)),
                session.token());
        assertThat(updated.getStatusCode()).isEqualTo(HttpStatus.OK);

        ResponseEntity<JsonNode> history = exchange(
                HttpMethod.GET,
                "/api/v1/employees/" + employeeId + "/shift-assignments",
                null,
                session.token());
        assertThat(history.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(history.getBody()).hasSize(1);
        JsonNode row = history.getBody().get(0);
        assertThat(row.get("shiftAssignmentId").asText()).isEqualTo(assignmentId);
        assertThat(row.get("effectiveFrom").asText()).isEqualTo(effectiveFrom.toString());
        assertThat(row.get("effectiveTo").isNull()).isTrue();
        assertThat(row.get("shiftName").asText()).isEqualTo("Renamed Shift");
        assertThat(LocalTime.parse(row.get("startTime").asText()))
                .isEqualTo(LocalTime.of(10, 0));

        ResponseEntity<JsonNode> deleteBlocked = exchange(
                HttpMethod.DELETE, "/api/v1/shifts/" + shiftId, null, session.token());
        assertThat(deleteBlocked.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(deleteBlocked.getBody().get("code").asText()).isEqualTo("SHIFT_IN_USE");

        ResponseEntity<JsonNode> deactivated = exchange(
                HttpMethod.PATCH,
                "/api/v1/shifts/" + shiftId + "/status",
                Map.of("status", "INACTIVE"),
                session.token());
        assertThat(deactivated.getStatusCode()).isEqualTo(HttpStatus.OK);

        ResponseEntity<JsonNode> current = exchange(
                HttpMethod.GET,
                "/api/v1/employees/" + employeeId + "/shift-assignments/current",
                null,
                session.token());
        assertThat(current.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(current.getBody().get("shiftId").asText()).isEqualTo(shiftId);
    }
}

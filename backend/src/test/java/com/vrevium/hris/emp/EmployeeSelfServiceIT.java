package com.vrevium.hris.emp;

import com.fasterxml.jackson.databind.JsonNode;
import com.vrevium.hris.audit.Phase9ITSupport;
import com.vrevium.hris.auth.dto.LoginResponse;
import com.vrevium.hris.auth.service.EmailService;
import com.vrevium.hris.tenant.entity.TenantUser;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class EmployeeSelfServiceIT extends Phase9ITSupport {

    private static final String NEW_PASSWORD = "FreshPass#2026";

    @Container
    protected static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>(DockerImageName.parse("postgres:17"));

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        databaseProperties(registry, POSTGRES);
    }

    @MockBean
    private EmailService emailService;

    @Override
    protected PostgreSQLContainer<?> postgresContainer() {
        return POSTGRES;
    }

    @Test
    void employeeCompletesOnboardingAndReachesSelfService() {
        Session admin = registerAndLogin("emp-self-service");
        String email = "self-" + admin.slug() + "@example.com";
        String employeeId = createEmployee(admin, email, "Sam", "Self");

        ResponseEntity<JsonNode> provisioned = exchange(
                HttpMethod.POST,
                "/api/v1/employees/" + employeeId + "/provision-user",
                null,
                admin.token());
        assertThat(provisioned.getStatusCode()).isEqualTo(HttpStatus.CREATED);

        ArgumentCaptor<TenantUser> userCaptor = ArgumentCaptor.forClass(TenantUser.class);
        ArgumentCaptor<String> tokenCaptor = ArgumentCaptor.forClass(String.class);
        verify(emailService).sendOnboardingEmail(userCaptor.capture(), tokenCaptor.capture());
        String onboardingToken = tokenCaptor.getValue();
        assertThat(userCaptor.getValue().getEmail()).isEqualTo(email);

        ResponseEntity<LoginResponse> before = restTemplate.exchange(
                "/api/v1/auth/login",
                HttpMethod.POST,
                new HttpEntity<>(Map.of("email", email, "password", PASSWORD), jsonHeaders(null)),
                LoginResponse.class);
        assertThat(before.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        ResponseEntity<JsonNode> onboarding = exchange(
                HttpMethod.POST,
                "/api/v1/auth/onboarding",
                Map.of("token", onboardingToken, "newPassword", NEW_PASSWORD),
                null);
        assertThat(onboarding.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);

        ResponseEntity<LoginResponse> login = restTemplate.exchange(
                "/api/v1/auth/login",
                HttpMethod.POST,
                new HttpEntity<>(
                        Map.of("email", email, "password", NEW_PASSWORD), jsonHeaders(null)),
                LoginResponse.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(login.getBody().emailVerified()).isTrue();
        assertThat(login.getBody().roles()).contains("EMPLOYEE");

        String token = login.getBody().accessToken();
        ResponseEntity<JsonNode> me = exchange(
                HttpMethod.GET, "/api/v1/employees/me", null, token);
        assertThat(me.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(me.getBody().get("employeeId").asText()).isEqualTo(employeeId);

        ResponseEntity<JsonNode> reuse = exchange(
                HttpMethod.POST,
                "/api/v1/auth/onboarding",
                Map.of("token", onboardingToken, "newPassword", NEW_PASSWORD),
                null);
        assertThat(reuse.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(reuse.getBody().get("code").asText()).isEqualTo("INVALID_TOKEN");
    }
}

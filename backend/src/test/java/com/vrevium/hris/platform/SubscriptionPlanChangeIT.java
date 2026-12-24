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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.JsonNode;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * GAP-M2-02: platform-admin tenant plan change with downgrade guard, history,
 * audit and tenant notification.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class SubscriptionPlanChangeIT extends Phase9ITSupport {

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
    void platformAdminChangesTenantPlanWithHistoryAuditAndDowngradeGuard() {
        String platformToken = platformAdminToken();
        String suffix = UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        String upgradeCode = "UPG_" + suffix;
        createPlan(platformToken, upgradeCode,
                Map.of("MAX_EMPLOYEES", 50L, "MAX_BRANCHES", 5L));

        Session tenant = registerAndLogin("plan-change");
        Session otherTenant = registerAndLogin("plan-change-other");

        // Tenant admins cannot call the platform plan-change endpoint.
        ResponseEntity<JsonNode> forbidden = exchange(
                HttpMethod.POST,
                "/api/v1/platform/tenants/" + tenant.tenantId() + "/subscription/change",
                Map.of("planCode", upgradeCode, "reason", "self service"),
                tenant.token());
        assertThat(forbidden.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        ResponseEntity<JsonNode> changed = exchange(
                HttpMethod.POST,
                "/api/v1/platform/tenants/" + tenant.tenantId() + "/subscription/change",
                Map.of("planCode", upgradeCode, "reason", "Growth plan agreed"),
                platformToken);
        assertThat(changed.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(changed.getBody().get("planCode").asString()).isEqualTo(upgradeCode);
        assertThat(changed.getBody().get("status").asString()).isEqualTo("ACTIVE");
        assertThat(changed.getBody().get("usage").toString()).contains("MAX_EMPLOYEES");

        ResponseEntity<JsonNode> history = exchange(
                HttpMethod.GET,
                "/api/v1/platform/tenants/" + tenant.tenantId() + "/subscription/history",
                null,
                platformToken);
        assertThat(history.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(history.getBody().size()).isEqualTo(1);
        assertThat(history.getBody().get(0).get("fromPlanCode").asString()).isEqualTo("FREE");
        assertThat(history.getBody().get(0).get("toPlanCode").asString()).isEqualTo(upgradeCode);
        assertThat(history.getBody().get(0).get("status")).isNull();
        assertThat(history.getBody().get(0).get("toStatus").asString()).isEqualTo("ACTIVE");

        assertThat(actions(auditEvents(tenant,
                "action=SUBSCRIPTION_PLAN_CHANGED&size=10")))
                .contains("SUBSCRIPTION_PLAN_CHANGED");
        assertThat(exchange(HttpMethod.GET, "/api/v1/platform/audit/events", null,
                platformToken).getBody().toString())
                .contains("SUBSCRIPTION_PLAN_CHANGED");

        // Target plan whose employee limit is below live usage blocks the change.
        String lowerCode = "LOW_" + suffix;
        createPlan(platformToken, lowerCode, Map.of("MAX_EMPLOYEES", 0L));
        ResponseEntity<JsonNode> blocked = exchange(
                HttpMethod.POST,
                "/api/v1/platform/tenants/" + tenant.tenantId() + "/subscription/change",
                Map.of("planCode", lowerCode, "reason", "Downgrade"),
                platformToken);
        assertThat(blocked.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(blocked.getBody().get("code").asString()).isEqualTo("PLAN_DOWNGRADE_BLOCKED");

        // A plan change for one tenant leaves another tenant on its own plan.
        ResponseEntity<JsonNode> otherSubscription = exchange(
                HttpMethod.GET, "/api/v1/tenant/subscription", null, otherTenant.token());
        assertThat(otherSubscription.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(otherSubscription.getBody().get("planCode").asString()).isEqualTo("FREE");
    }

    @Test
    void retiredFeaturesAreNoLongerAdvertisedOrSynced() {
        Session tenant = registerAndLogin("plan-features");
        ResponseEntity<JsonNode> subscription = exchange(
                HttpMethod.GET, "/api/v1/tenant/subscription", null, tenant.token());
        assertThat(subscription.getStatusCode()).isEqualTo(HttpStatus.OK);
        String usage = subscription.getBody().get("usage").toString();
        assertThat(usage).contains("MAX_EMPLOYEES");
        assertThat(usage)
                .doesNotContain("API_ACCESS")
                .doesNotContain("API_CALLS_PER_MONTH")
                .doesNotContain("ADVANCED_REPORTS");

        String platformToken = platformAdminToken();
        ResponseEntity<JsonNode> plans = exchange(
                HttpMethod.GET, "/api/v1/platform/subscription-plans", null, platformToken);
        assertThat(plans.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(plans.getBody().toString())
                .doesNotContain("API_ACCESS")
                .doesNotContain("API_CALLS_PER_MONTH")
                .doesNotContain("ADVANCED_REPORTS");

        ResponseEntity<JsonNode> features = exchange(
                HttpMethod.GET, "/api/v1/platform/features", null, platformToken);
        assertThat(features.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(features.getBody().toString())
                .doesNotContain("API_ACCESS")
                .doesNotContain("API_CALLS_PER_MONTH")
                .doesNotContain("ADVANCED_REPORTS");
    }

    @Test
    void planFeatureLimitsAreEnforcedAfterPlanChange() {
        String platformToken = platformAdminToken();
        String code = "BRZ_" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        createPlan(platformToken, code, Map.of("MAX_BRANCHES", 0L, "MAX_EMPLOYEES", 50L));
        Session tenant = registerAndLogin("plan-entitlement");
        ResponseEntity<JsonNode> changed = exchange(
                HttpMethod.POST,
                "/api/v1/platform/tenants/" + tenant.tenantId() + "/subscription/change",
                Map.of("planCode", code, "reason", "Enforcement check"),
                platformToken);
        assertThat(changed.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(changed.getBody().toString())
                .contains("MAX_BRANCHES")
                .doesNotContain("API_ACCESS");

        ResponseEntity<JsonNode> branch = exchange(
                HttpMethod.POST,
                "/api/v1/org/branches",
                Map.of("branchCode", "BR0" + UUID.randomUUID().toString().substring(0, 4),
                        "branchName", "Blocked Branch"),
                tenant.token());
        assertThat(branch.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(branch.getBody().get("code").asString()).isEqualTo("PLAN_LIMIT_REACHED");
    }

    private void createPlan(String platformToken, String code, Map<String, Long> limits) {
        ResponseEntity<JsonNode> created = exchange(
                HttpMethod.POST,
                "/api/v1/platform/subscription-plans",
                Map.of(
                        "code", code,
                        "name", "Plan " + code,
                        "monthlyPrice", 100,
                        "annualPrice", 1000,
                        "currencyCode", "INR",
                        "trialDays", 14,
                        "publicPlan", true,
                        "sortOrder", 900,
                        "active", true,
                        "featureLimits", limits),
                platformToken);
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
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

package com.vrevium.hris.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * SEC-005: production-only flags must not be enabled under a non-prod profile.
 */
class StartupConfigValidatorTest {

    @Test
    void prodFlagsOutsideProdProfileFailFast() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("staging");
        environment.setProperty("server.ssl.enabled", "true");

        assertThatThrownBy(() -> StartupConfigValidator.assertProfileMatchesHardening(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("require the 'prod' profile")
                .hasMessageContaining("staging");
    }

    @Test
    void secureRefreshCookieOutsideProdProfileFailsFast() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");
        environment.setProperty("app.auth.refresh-cookie-secure", "true");

        assertThatThrownBy(() -> StartupConfigValidator.assertProfileMatchesHardening(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("app.auth.refresh-cookie-secure=true");
    }

    @Test
    void prodProfileWithSecureCookieAndTlsIsAccepted() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        environment.setProperty("server.ssl.enabled", "true");
        environment.setProperty("app.auth.refresh-cookie-secure", "true");

        assertThatCode(() -> StartupConfigValidator.assertProfileMatchesHardening(environment))
                .doesNotThrowAnyException();
    }

    @Test
    void devProfileWithoutProdFlagsIsAccepted() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");

        assertThatCode(() -> StartupConfigValidator.assertProfileMatchesHardening(environment))
                .doesNotThrowAnyException();
    }

    @Test
    void prodProfileRejectsDisabledEmailVerification() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        environment.setProperty("app.email.verification-required", "false");

        assertThatThrownBy(() -> StartupConfigValidator.assertEmailVerificationPolicy(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("app.email.verification-required=false")
                .hasMessageContaining("prod");
    }

    @Test
    void prodProfileAcceptsRequiredEmailVerification() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        environment.setProperty("app.email.verification-required", "true");

        assertThatCode(() -> StartupConfigValidator.assertEmailVerificationPolicy(environment))
                .doesNotThrowAnyException();
    }

    @Test
    void prodProfileRejectsBlankStorageRoot() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        environment.setProperty("app.storage.root", "");

        assertThatThrownBy(() -> StartupConfigValidator.assertStorageRoot(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("APP_STORAGE_ROOT must be set");
    }

    @Test
    void prodProfileRejectsTemporaryStorageRoot() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        environment.setProperty("APP_STORAGE_ROOT",
                java.nio.file.Paths.get(System.getProperty("java.io.tmpdir"), "vrevium-hris-storage")
                        .toString());

        assertThatThrownBy(() -> StartupConfigValidator.assertStorageRoot(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("temporary directory");
    }

    @Test
    void prodProfileRejectsTmpLiteralStorageRoot() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        environment.setProperty("APP_STORAGE_ROOT", "/tmp/vrevium-hris-storage");

        assertThatThrownBy(() -> StartupConfigValidator.assertStorageRoot(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("temporary directory");
    }

    @Test
    void prodProfileAcceptsPersistentStorageRoot() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        environment.setProperty("APP_STORAGE_ROOT", "/var/lib/vrevium-hris/storage");

        assertThatCode(() -> StartupConfigValidator.assertStorageRoot(environment))
                .doesNotThrowAnyException();
    }

    @Test
    void nonProdProfileAllowsDefaultStorageRoot() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");

        assertThatCode(() -> StartupConfigValidator.assertStorageRoot(environment))
                .doesNotThrowAnyException();
    }

    @Test
    void devProfileAllowsDisabledEmailVerification() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");
        environment.setProperty("app.email.verification-required", "false");

        assertThatCode(() -> StartupConfigValidator.assertEmailVerificationPolicy(environment))
                .doesNotThrowAnyException();
    }

    @Test
    void prodProfileRejectsSimulatedPayments() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        environment.setProperty("app.billing.simulation-enabled", "true");
        environment.setProperty("app.billing.simulated-secret", "explicit-test-secret");

        assertThatThrownBy(() -> StartupConfigValidator.assertBillingSafety(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("BILLING_SIMULATION_ENABLED=true")
                .hasMessageContaining("prod");
    }

    @Test
    void prodProfileRejectsRazorpayTestKeys() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        environment.setProperty("app.billing.razorpay-key-id", "rzp_test_example");
        environment.setProperty("app.billing.razorpay-key-secret", "test-secret");

        assertThatThrownBy(() -> StartupConfigValidator.assertBillingSafety(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("test-mode")
                .hasMessageContaining("prod");
    }

    @Test
    void liveRazorpayKeysAreRefusedInEveryProfile() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");
        environment.setProperty("app.billing.razorpay-key-id", "rzp_live_example");
        environment.setProperty("app.billing.razorpay-key-secret", "live-secret");

        assertThatThrownBy(() -> StartupConfigValidator.assertBillingSafety(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("rzp_live_");
    }

    @Test
    void simulationRequiresAnExplicitSecret() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");
        environment.setProperty("app.billing.simulation-enabled", "true");
        environment.setProperty("app.billing.simulated-secret", "");

        assertThatThrownBy(() -> StartupConfigValidator.assertBillingSafety(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("BILLING_SIMULATED_SECRET")
                .hasMessageContaining("no default");
    }

    @Test
    void devProfileAcceptsDisabledSimulationAndTestKeys() {
        MockEnvironment devSimulation = new MockEnvironment();
        devSimulation.setActiveProfiles("dev");
        assertThatCode(() -> StartupConfigValidator.assertBillingSafety(devSimulation))
                .doesNotThrowAnyException();

        MockEnvironment devTestKeys = new MockEnvironment();
        devTestKeys.setActiveProfiles("dev");
        devTestKeys.setProperty("app.billing.razorpay-key-id", "rzp_test_example");
        devTestKeys.setProperty("app.billing.razorpay-key-secret", "test-secret");
        assertThatCode(() -> StartupConfigValidator.assertBillingSafety(devTestKeys))
                .doesNotThrowAnyException();
    }
}

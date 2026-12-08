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
}

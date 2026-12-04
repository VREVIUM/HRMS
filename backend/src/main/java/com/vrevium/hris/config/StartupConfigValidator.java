package com.vrevium.hris.config;

import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.util.StringUtils;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Validates required environment variables before any DataSource or JWT bean is
 * created. Missing values fail startup with an actionable message instead of
 * falling back to insecure defaults.
 */
@Configuration
public class StartupConfigValidator {

    private static final int MIN_JWT_SECRET_BYTES = 32;

    private static final List<String> REQUIRED_VARIABLES = List.of(
            "DB_URL",
            "DB_USERNAME",
            "DB_PASSWORD",
            "APP_DB_RUNTIME_USERNAME",
            "APP_DB_RUNTIME_PASSWORD",
            "JWT_SECRET"
    );

    private static final List<String> REQUIRED_PROD_MAIL_VARIABLES = List.of(
            "MAIL_FROM",
            "MAIL_HOST",
            "MAIL_PORT",
            "MAIL_USERNAME",
            "MAIL_PASSWORD"
    );

    @Bean
    static BeanFactoryPostProcessor startupEnvironmentValidator(Environment environment) {
        return beanFactory -> {
            List<String> missing = new ArrayList<>(REQUIRED_VARIABLES.stream()
                    .filter(name -> !StringUtils.hasText(environment.getProperty(name)))
                    .toList());

            boolean prodProfile = Arrays.asList(environment.getActiveProfiles()).contains("prod");
            if (prodProfile) {
                missing.addAll(REQUIRED_PROD_MAIL_VARIABLES.stream()
                        .filter(name -> !StringUtils.hasText(environment.getProperty(name)))
                        .toList());
            }

            if (!missing.isEmpty()) {
                throw new IllegalStateException(
                        "Missing required environment variables: " + String.join(", ", missing)
                                + ". Copy backend/.env.example to backend/.env or export the variables before starting the backend.");
            }

            String jwtSecret = environment.getProperty("JWT_SECRET");
            if (jwtSecret != null
                    && jwtSecret.getBytes(StandardCharsets.UTF_8).length < MIN_JWT_SECRET_BYTES) {
                throw new IllegalStateException(
                        "JWT_SECRET must be at least " + MIN_JWT_SECRET_BYTES
                                + " bytes long (configured length: "
                                + jwtSecret.getBytes(StandardCharsets.UTF_8).length + " bytes).");
            }
        };
    }
}

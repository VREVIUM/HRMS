package com.vrevium.hris.config;

import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.util.StringUtils;

import java.util.List;

/**
 * Validates required database environment variables before any DataSource bean
 * is created. Missing values fail startup with an actionable message instead of
 * falling back to insecure defaults.
 */
@Configuration
public class DatabaseConfig {

    private static final List<String> REQUIRED_VARIABLES = List.of(
            "DB_URL",
            "DB_USERNAME",
            "DB_PASSWORD",
            "APP_DB_RUNTIME_USERNAME",
            "APP_DB_RUNTIME_PASSWORD"
    );

    @Bean
    static BeanFactoryPostProcessor databaseEnvironmentValidator(Environment environment) {
        return beanFactory -> {
            List<String> missing = REQUIRED_VARIABLES.stream()
                    .filter(name -> !StringUtils.hasText(environment.getProperty(name)))
                    .toList();
            if (!missing.isEmpty()) {
                throw new IllegalStateException(
                        "Missing required database environment variables: " + String.join(", ", missing)
                                + ". Copy backend/.env.example to backend/.env or export the variables before starting the backend.");
            }
        };
    }
}

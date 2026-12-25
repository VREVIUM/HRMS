package com.vrevium.hris.scheduler.config;

import com.vrevium.hris.platform.config.OffboardingProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

@Configuration
@EnableConfigurationProperties({ScheduledJobsProperties.class, AuditRetentionProperties.class,
        DataRetentionProperties.class, OffboardingProperties.class})
public class SchedulerConfig {

    @Configuration
    @EnableScheduling
    @ConditionalOnProperty(
            prefix = "app.scheduler",
            name = "enabled",
            havingValue = "true")
    static class SchedulingEnabled {
    }
}

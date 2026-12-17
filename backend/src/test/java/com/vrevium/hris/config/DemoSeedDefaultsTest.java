package com.vrevium.hris.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class DemoSeedDefaultsTest {

    @Test
    void demoSeedingDefaultsToDisabledAndPasswordComesFromEnvironment() throws IOException {
        YamlPropertySourceLoader loader = new YamlPropertySourceLoader();
        List<PropertySource<?>> sources =
                loader.load("application", new ClassPathResource("application.yml"));
        assertThat(sources).isNotEmpty();
        PropertySource<?> source = sources.get(0);
        assertThat(source.getProperty("app.demo.seed-enabled"))
                .isEqualTo("${DEMO_SEED_ENABLED:false}");
        assertThat(source.getProperty("app.demo.admin-password"))
                .isEqualTo("${DEMO_ADMIN_PASSWORD:}");
    }
}

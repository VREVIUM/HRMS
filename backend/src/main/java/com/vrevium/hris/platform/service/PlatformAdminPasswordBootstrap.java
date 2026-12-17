package com.vrevium.hris.platform.service;

import com.vrevium.hris.platform.config.PlatformAdminSeedGuard;
import com.vrevium.hris.platform.entity.PlatformUser;
import com.vrevium.hris.platform.repository.PlatformUserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.Arrays;

/**
 * Initializes the seeded platform administrator credential from
 * APP_PLATFORM_ADMIN_EMAIL and APP_PLATFORM_ADMIN_PASSWORD on every startup.
 * Runs before {@link PlatformAdminSeedGuard} so a configured prod deployment
 * can start. No usable credential exists in a migration (PA-01).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class PlatformAdminPasswordBootstrap implements CommandLineRunner {

    public static final String DEFAULT_ADMIN_EMAIL = "platform.admin@vrevium.local";

    private static final Logger log = LoggerFactory.getLogger(PlatformAdminPasswordBootstrap.class);

    private final PlatformUserRepository platformUserRepository;
    private final PasswordEncoder passwordEncoder;
    private final Environment environment;

    public PlatformAdminPasswordBootstrap(
            PlatformUserRepository platformUserRepository,
            PasswordEncoder passwordEncoder,
            Environment environment) {
        this.platformUserRepository = platformUserRepository;
        this.passwordEncoder = passwordEncoder;
        this.environment = environment;
    }

    @Override
    public void run(String... args) {
        String password = environment.getProperty("APP_PLATFORM_ADMIN_PASSWORD");
        String configuredEmail = environment.getProperty("APP_PLATFORM_ADMIN_EMAIL");
        String email = StringUtils.hasText(configuredEmail)
                ? configuredEmail.trim()
                : DEFAULT_ADMIN_EMAIL;

        if (StringUtils.hasText(password)) {
            // The environment secret is authoritative on every startup. This
            // keeps a seeded or previously rotated hash from diverging from the
            // deployment's declared credential.
            PlatformUser platformUser = platformUserRepository.findFirstByOrderByCreatedAtAsc()
                    .orElseThrow(() -> new IllegalStateException(
                            "Platform administrator seed row is missing"));
            boolean changed = false;
            if (!email.equalsIgnoreCase(platformUser.getEmail())) {
                platformUser.changeEmail(email);
                changed = true;
            }
            if (!passwordEncoder.matches(password, platformUser.getPasswordHash())) {
                platformUser.changePasswordHash(passwordEncoder.encode(password));
                changed = true;
            }
            if (changed) {
                platformUserRepository.saveAndFlush(platformUser);
            }
            log.info("platform admin credential synchronized from environment");
            return;
        }

        boolean placeholderPresent = platformUserRepository.existsByPasswordHash(
                PlatformAdminSeedGuard.PLACEHOLDER_PASSWORD_HASH);
        if (!placeholderPresent) {
            return;
        }

        boolean prodProfile = Arrays.asList(environment.getActiveProfiles()).contains("prod");
        if (prodProfile) {
            // PlatformAdminSeedGuard performs the hard failure with the
            // actionable message. This warning keeps the sequence explicit.
            log.warn("APP_PLATFORM_ADMIN_PASSWORD is not set; prod startup will be refused while the placeholder remains");
        } else {
            log.warn("APP_PLATFORM_ADMIN_PASSWORD is not set; platform administrator login remains unavailable");
        }
    }
}

package com.vrevium.hris.auth.service;

import com.vrevium.hris.auth.entity.LoginAttempt;
import com.vrevium.hris.auth.repository.LoginAttemptRepository;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;

@Service
public class AuthLoginAttemptService {

    private static final int MAX_FAILURES = 5;
    private static final Duration FAILURE_WINDOW = Duration.ofMinutes(15);
    private static final Duration LOCK_DURATION = Duration.ofMinutes(30);

    private final LoginAttemptRepository loginAttemptRepository;

    public AuthLoginAttemptService(LoginAttemptRepository loginAttemptRepository) {
        this.loginAttemptRepository = loginAttemptRepository;
    }

    /**
     * Locks an email after five failures inside a 15-minute window. The lock
     * lasts 30 minutes from the most recent failure. A successful login resets
     * the failure history used by this check. IP addresses are recorded for
     * audit but do not weaken the account lock.
     */
    public boolean isLocked(String email) {
        String normalizedEmail = normalize(email);
        Instant now = Instant.now();
        Instant lastSuccess = loginAttemptRepository
                .findLastSuccessAt(normalizedEmail)
                .orElse(Instant.EPOCH);
        Instant lastFailure = loginAttemptRepository
                .findLastFailureAt(normalizedEmail, lastSuccess)
                .orElse(null);
        if (lastFailure == null) {
            return false;
        }
        long failures = loginAttemptRepository.countFailuresBetween(
                normalizedEmail,
                lastFailure.minus(FAILURE_WINDOW),
                lastFailure);
        return failures >= MAX_FAILURES && now.isBefore(lastFailure.plus(LOCK_DURATION));
    }

    public void recordSuccess(String email, String ipAddress) {
        loginAttemptRepository.save(new LoginAttempt(normalize(email), ipAddress, true, null));
    }

    public void recordFailure(String email, String ipAddress, String reason) {
        String safeReason = reason == null ? null : reason.substring(0, Math.min(reason.length(), 100));
        loginAttemptRepository.save(new LoginAttempt(normalize(email), ipAddress, false, safeReason));
    }

    private String normalize(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }
}

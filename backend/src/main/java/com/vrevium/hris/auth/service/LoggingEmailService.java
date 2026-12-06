package com.vrevium.hris.auth.service;

import com.vrevium.hris.tenant.entity.TenantUser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

/**
 * Development/test email delivery. The raw token is logged only to the
 * dedicated EMAIL_LINK logger so it never appears in the ordinary application
 * log stream. Phase 9 replaces this with real SMTP delivery.
 */
@Service
@Profile("!prod")
public class LoggingEmailService implements EmailService {

    private static final Logger emailLinkLog = LoggerFactory.getLogger("EMAIL_LINK");

    private final EmailCaptureService captureService;
    private final String frontendBaseUrl;

    public LoggingEmailService(
            EmailCaptureService captureService,
            @Value("${app.auth.frontend-base-url:http://localhost:5173}") String frontendBaseUrl) {
        this.captureService = captureService;
        this.frontendBaseUrl = frontendBaseUrl;
    }

    @Override
    public void sendVerificationEmail(TenantUser user, String rawToken) {
        String link = frontendBaseUrl + "/verify-email?token=" + rawToken;
        emailLinkLog.info("[EMAIL_VERIFICATION] to={} link={}", user.getEmail(), link);
        captureService.record(user.getEmail(), "EMAIL_VERIFICATION", rawToken, link);
    }

    @Override
    public void sendPasswordResetEmail(TenantUser user, String rawToken) {
        String link = frontendBaseUrl + "/reset-password?token=" + rawToken;
        emailLinkLog.info("[PASSWORD_RESET] to={} link={}", user.getEmail(), link);
        captureService.record(user.getEmail(), "PASSWORD_RESET", rawToken, link);
    }

    @Override
    public void sendOnboardingEmail(TenantUser user, String rawToken) {
        String link = frontendBaseUrl + "/onboarding?token=" + rawToken;
        emailLinkLog.info("[EMPLOYEE_ONBOARDING] to={} link={}", user.getEmail(), link);
        captureService.record(user.getEmail(), "EMPLOYEE_ONBOARDING", rawToken, link);
    }
}

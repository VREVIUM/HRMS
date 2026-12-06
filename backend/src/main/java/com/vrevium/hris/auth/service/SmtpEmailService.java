package com.vrevium.hris.auth.service;

import com.vrevium.hris.tenant.entity.TenantUser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

/**
 * Production SMTP email delivery. Required MAIL_* configuration is validated
 * at startup by StartupConfigValidator.
 */
@Service
@Profile("prod")
public class SmtpEmailService implements EmailService {

    private final JavaMailSender mailSender;
    private final String fromAddress;
    private final String frontendBaseUrl;

    public SmtpEmailService(
            JavaMailSender mailSender,
            @Value("${MAIL_FROM}") String fromAddress,
            @Value("${app.auth.frontend-base-url}") String frontendBaseUrl) {
        this.mailSender = mailSender;
        this.fromAddress = fromAddress;
        this.frontendBaseUrl = frontendBaseUrl;
    }

    @Override
    public void sendVerificationEmail(TenantUser user, String rawToken) {
        String link = frontendBaseUrl + "/verify-email?token=" + rawToken;
        send(user.getEmail(), "Verify your Vrevium HRIS email",
                "Hello " + user.getDisplayName() + ",\n\n"
                        + "Verify your email address by opening this link:\n" + link + "\n\n"
                        + "This link expires in 24 hours.\n");
    }

    @Override
    public void sendPasswordResetEmail(TenantUser user, String rawToken) {
        String link = frontendBaseUrl + "/reset-password?token=" + rawToken;
        send(user.getEmail(), "Reset your Vrevium HRIS password",
                "Hello " + user.getDisplayName() + ",\n\n"
                        + "Reset your password by opening this link:\n" + link + "\n\n"
                        + "This link expires in 60 minutes. If you did not request this, ignore this email.\n");
    }

    @Override
    public void sendOnboardingEmail(TenantUser user, String rawToken) {
        String link = frontendBaseUrl + "/onboarding?token=" + rawToken;
        send(user.getEmail(), "Welcome to Vrevium HRIS - set your password",
                "Hello " + user.getDisplayName() + ",\n\n"
                        + "Your employee account has been created. Set your password and verify your email by opening this link:\n"
                        + link + "\n\n"
                        + "This link expires in 24 hours.\n");
    }

    private void send(String to, String subject, String body) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(fromAddress);
        message.setTo(to);
        message.setSubject(subject);
        message.setText(body);
        mailSender.send(message);
    }
}

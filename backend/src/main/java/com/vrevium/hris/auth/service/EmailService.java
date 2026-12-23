package com.vrevium.hris.auth.service;

import com.vrevium.hris.tenant.entity.TenantUser;

public interface EmailService {

    void sendVerificationEmail(TenantUser user, String rawToken);

    void sendPasswordResetEmail(TenantUser user, String rawToken);

    /**
     * First-login onboarding: the employee sets a password and verifies the
     * address in one step. Used by employee account provisioning.
     */
    void sendOnboardingEmail(TenantUser user, String rawToken);

    /**
     * Sends a workflow notification email rendered from a notification
     * template. Delivery failures are reported by throwing; the caller records
     * the failure on the notification outbox row and does not roll back the
     * business transaction.
     */
    void sendWorkflowEmail(
            java.util.UUID tenantId,
            String toEmail,
            String templateCode,
            String subject,
            String body);
}

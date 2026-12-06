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
}

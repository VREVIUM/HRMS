package com.vrevium.hris.tenant;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Arrays;
import java.util.UUID;

/**
 * Opens the tenant context for a request when a trusted tenant identity is
 * already available.
 *
 * <p>Phase 3 authentication will place the authenticated tenant id in the
 * {@link #TENANT_ID_ATTRIBUTE} request attribute. Until then the filter does
 * nothing in production. A test-only header is accepted only when
 * {@code app.tenant.test-header.enabled=true} and the prod profile is not
 * active.</p>
 */
@Component
public class TenantContextFilter extends OncePerRequestFilter {

    public static final String TENANT_ID_ATTRIBUTE = "com.vrevium.hris.tenantId";
    public static final String TEST_TENANT_HEADER = "X-Test-Tenant-Id";

    private final boolean testHeaderEnabled;
    private final boolean prodProfile;

    public TenantContextFilter(
            @Value("${app.tenant.test-header.enabled:false}") boolean testHeaderEnabled,
            Environment environment) {
        this.testHeaderEnabled = testHeaderEnabled;
        this.prodProfile = Arrays.asList(environment.getActiveProfiles()).contains("prod");
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        UUID tenantId = resolveTenantId(request);
        if (tenantId != null) {
            TenantContext.open(tenantId);
        }
        try {
            filterChain.doFilter(request, response);
        } finally {
            if (tenantId != null) {
                TenantContext.close();
            }
        }
    }

    private UUID resolveTenantId(HttpServletRequest request) {
        Object attribute = request.getAttribute(TENANT_ID_ATTRIBUTE);
        if (attribute instanceof UUID tenantId) {
            return tenantId;
        }
        if (!testHeaderEnabled || prodProfile) {
            return null;
        }
        String header = request.getHeader(TEST_TENANT_HEADER);
        if (header == null || header.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(header.trim());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }
}

package com.vrevium.hris.security;

import com.vrevium.hris.auth.entity.MfaCredential;
import com.vrevium.hris.auth.service.MfaService;
import com.vrevium.hris.exception.ErrorResponse;
import com.vrevium.hris.observability.CorrelationIdFilter;
import com.vrevium.hris.security.jwt.JwtService;
import com.vrevium.hris.security.jwt.JwtValidationException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.UUID;

/**
 * PADM-024/PADM-004/PADM-005: evaluates platform URL authorization before MVC
 * body validation, so a wrong-role caller gets 403 (or 401 when anonymous)
 * regardless of body validity. Enforces mandatory MFA, the role-by-endpoint
 * matrix and step-up for destructive actions. Shared global-master reads stay
 * allowed for tenant permissions and are enforced again by method security.
 */
public class PlatformAuthorizationFilter extends OncePerRequestFilter {

    private static final String PLATFORM_PREFIX = "/api/v1/platform";
    private static final String STEP_UP_HEADER = "X-Step-Up-Token";

    private static final Set<String> SHARED_READ_PATHS = Set.of(
            "/api/v1/platform/countries",
            "/api/v1/platform/states",
            "/api/v1/platform/cities",
            "/api/v1/platform/currencies",
            "/api/v1/platform/timezones",
            "/api/v1/platform/date-formats",
            "/api/v1/platform/employment-types",
            "/api/v1/platform/document-categories",
            "/api/v1/platform/genders",
            "/api/v1/platform/marital-statuses",
            "/api/v1/platform/leave-categories",
            "/api/v1/platform/punch-types",
            "/api/v1/platform/attendance-statuses");

    private final JsonMapper objectMapper;
    private final JwtService jwtService;
    private final MfaService mfaService;

    public PlatformAuthorizationFilter(
            JsonMapper objectMapper,
            JwtService jwtService,
            MfaService mfaService) {
        this.objectMapper = objectMapper;
        this.jwtService = jwtService;
        this.mfaService = mfaService;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean platformPath = path.equals(PLATFORM_PREFIX) || path.startsWith(PLATFORM_PREFIX + "/");
        if (!platformPath) {
            filterChain.doFilter(request, response);
            return;
        }
        if ("GET".equalsIgnoreCase(request.getMethod()) && SHARED_READ_PATHS.contains(path)) {
            filterChain.doFilter(request, response);
            return;
        }
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null
                || !authentication.isAuthenticated()
                || !(authentication.getPrincipal() instanceof AuthenticatedUser user)) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED,
                    "UNAUTHORIZED", "Authentication is required");
            return;
        }
        if (PlatformRoles.isPendingMfaOnly(user.roles())) {
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    "MFA_REQUIRED", "Enroll multi-factor authentication before using the platform console");
            return;
        }
        String role = PlatformRoles.capabilityRole(user.roles());
        if (role == null) {
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    "FORBIDDEN", "Access is denied");
            return;
        }
        // PADM-005: live check so disabling MFA closes existing access tokens.
        if (!mfaService.isMfaEnabled(
                null, MfaCredential.OWNER_PLATFORM_USER, user.userId())) {
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    "MFA_REQUIRED", "Multi-factor authentication is required for platform operators");
            return;
        }
        if (!PlatformRoles.allows(role, request.getMethod(), path)) {
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    "FORBIDDEN", "Your platform role cannot perform this action");
            return;
        }
        if (PlatformRoles.stepUpRequired(request.getMethod(), path)) {
            String stepUpToken = request.getHeader(STEP_UP_HEADER);
            if (stepUpToken == null || stepUpToken.isBlank()) {
                writeError(response, HttpServletResponse.SC_FORBIDDEN,
                        "STEP_UP_REQUIRED",
                        "Confirm your identity with a fresh authenticator code");
                return;
            }
            try {
                UUID stepUpUser = jwtService.parseStepUpToken(stepUpToken);
                if (!user.userId().equals(stepUpUser)) {
                    throw new JwtValidationException("Step-up token belongs to another user", null);
                }
            } catch (JwtValidationException ex) {
                writeError(response, HttpServletResponse.SC_FORBIDDEN,
                        "INVALID_STEP_UP_TOKEN",
                        "Step-up confirmation is invalid or expired");
                return;
            }
        }
        filterChain.doFilter(request, response);
    }

    private void writeError(
            HttpServletResponse response,
            int status,
            String code,
            String message) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        objectMapper.writeValue(response.getWriter(),
                ErrorResponse.of(code, message, CorrelationIdFilter.currentRequestId()));
    }
}

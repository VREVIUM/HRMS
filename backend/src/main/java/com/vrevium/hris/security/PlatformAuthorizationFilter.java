package com.vrevium.hris.security;

import com.vrevium.hris.exception.ErrorResponse;
import com.vrevium.hris.observability.CorrelationIdFilter;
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

/**
 * PADM-024: evaluates platform URL authorization before MVC body validation,
 * so a wrong-role caller gets 403 (or 401 when anonymous) regardless of body
 * validity. Shared global-master reads stay allowed for tenant permissions and
 * are enforced again by method security.
 */
public class PlatformAuthorizationFilter extends OncePerRequestFilter {

    private static final String PLATFORM_PREFIX = "/api/v1/platform";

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

    public PlatformAuthorizationFilter(JsonMapper objectMapper) {
        this.objectMapper = objectMapper;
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
        boolean platformOperator = user.roles().stream()
                .anyMatch(role -> "PLATFORM_ADMIN".equals(role) || role.startsWith("PLATFORM_"));
        if (!platformOperator) {
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    "FORBIDDEN", "Access is denied");
            return;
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

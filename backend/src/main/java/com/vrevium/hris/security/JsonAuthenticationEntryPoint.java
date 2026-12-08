package com.vrevium.hris.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrevium.hris.exception.ErrorResponse;
import com.vrevium.hris.observability.CorrelationIdFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * Returns the documented {@code {code, message, correlationId}} envelope for an
 * unauthenticated request (API-004). The correlation id is the request id that
 * {@link CorrelationIdFilter} already wrote to MDC and to
 * {@code X-Request-Id}, so the body and the header always agree (BE-003).
 */
public class JsonAuthenticationEntryPoint implements AuthenticationEntryPoint {

    private final ObjectMapper objectMapper;

    public JsonAuthenticationEntryPoint(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    public void commence(
            HttpServletRequest request,
            HttpServletResponse response,
            AuthenticationException authException) throws IOException {
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        objectMapper.writeValue(response.getWriter(),
                ErrorResponse.of(
                        "UNAUTHORIZED",
                        "Authentication is required",
                        CorrelationIdFilter.currentRequestId()));
    }
}

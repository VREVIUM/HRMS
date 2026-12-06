package com.vrevium.hris.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Arrays;

/**
 * Security headers for every response. HSTS and CSP are prod-only because the
 * dev profile serves Vite HMR over HTTP and needs inline/eval allowances
 * (D-61).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class SecurityHeadersFilter extends OncePerRequestFilter {

    private static final String CSP_PROD =
            "default-src 'self'; frame-ancestors 'none'; object-src 'none'";

    private final boolean prodProfile;

    @org.springframework.beans.factory.annotation.Autowired
    public SecurityHeadersFilter(Environment environment) {
        this.prodProfile = Arrays.asList(environment.getActiveProfiles()).contains("prod");
    }

    public SecurityHeadersFilter(boolean prodProfile) {
        this.prodProfile = prodProfile;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("X-Frame-Options", "DENY");
        response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        response.setHeader(
                "Permissions-Policy", "geolocation=(), microphone=(), camera=()");
        if (prodProfile) {
            response.setHeader(
                    "Strict-Transport-Security", "max-age=31536000; includeSubDomains");
            response.setHeader("Content-Security-Policy", CSP_PROD);
        }
        filterChain.doFilter(request, response);
    }
}

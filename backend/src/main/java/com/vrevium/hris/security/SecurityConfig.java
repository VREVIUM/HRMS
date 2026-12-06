package com.vrevium.hris.security;

import com.vrevium.hris.security.jwt.JwtAuthenticationFilter;
import com.vrevium.hris.security.jwt.JwtService;
import com.vrevium.hris.tenant.TenantContextFilter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Stateless JWT security for Phase 3.
 *
 * <p>Public endpoints are limited to registration, login, refresh, password
 * recovery, email verification, health, and (dev only) API documentation.
 * Everything else under {@code /api/v1/**} requires a valid access token.
 * Refresh tokens travel in an httpOnly, SameSite=Strict cookie scoped to
 * {@code /api/v1/auth}.</p>
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final List<String> allowedOrigins;
    private final boolean publicApiDocs;
    private final boolean testHeaderEnabled;
    private final boolean prodProfile;
    private final boolean emailCaptureEnabled;
    private final JwtService jwtService;

    public SecurityConfig(
            @Value("${app.cors.allowed-origins:http://localhost:5173}") String allowedOrigins,
            @Value("${app.security.public-api-docs:false}") boolean publicApiDocs,
            @Value("${app.tenant.test-header.enabled:false}") boolean testHeaderEnabled,
            @Value("${app.email.capture-enabled:false}") boolean emailCaptureEnabled,
            Environment environment,
            JwtService jwtService) {
        this.allowedOrigins = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isEmpty())
                .toList();
        this.publicApiDocs = publicApiDocs;
        this.testHeaderEnabled = testHeaderEnabled;
        this.emailCaptureEnabled = emailCaptureEnabled;
        this.prodProfile = Arrays.asList(environment.getActiveProfiles()).contains("prod");
        this.jwtService = jwtService;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        List<String> publicPaths = new ArrayList<>(List.of(
                "/api/v1/health",
                "/api/v1/auth/register",
                "/api/v1/auth/login",
                "/api/v1/auth/refresh",
                "/api/v1/auth/forgot-password",
                "/api/v1/auth/reset-password",
                "/api/v1/auth/onboarding",
                "/api/v1/auth/verify-email",
                "/actuator/health",
                "/error"
        ));
        if (publicApiDocs) {
            publicPaths.addAll(List.of(
                    "/actuator/info",
                    "/v3/api-docs/**",
                    "/swagger-ui/**",
                    "/swagger-ui.html"
            ));
        }
        if (emailCaptureEnabled && !prodProfile) {
            publicPaths.add("/api/v1/auth/dev/email-links");
        }

        http
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                // CSRF is disabled because the access token is a bearer token and
                // the refresh cookie is SameSite=Strict and scoped to
                // /api/v1/auth. Revisit if browser-based cross-site auth is added.
                .csrf(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(publicPaths.toArray(String[]::new)).permitAll()
                        .anyRequest().authenticated()
                );

        if (prodProfile) {
            http.addFilterBefore(new TenantHeaderRejectionFilter(), JwtAuthenticationFilter.class);
        }
        http.addFilterBefore(new JwtAuthenticationFilter(jwtService), UsernamePasswordAuthenticationFilter.class);
        if (!prodProfile) {
            http.addFilterAfter(
                    new TenantContextFilter(testHeaderEnabled, false),
                    JwtAuthenticationFilter.class);
        }

        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(allowedOrigins);
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}

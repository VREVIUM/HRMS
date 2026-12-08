package com.vrevium.hris.security;

import com.vrevium.hris.observability.CorrelationIdFilter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Small per-IP, in-memory fixed-window limiter for the three public auth
 * endpoints (D-61). Single-node only; a distributed limiter is a post-1.0
 * item. Unknown proxy headers are not trusted beyond the first
 * X-Forwarded-For entry, which the deployment documentation requires the
 * reverse proxy to set.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RateLimitFilter extends OncePerRequestFilter {

    private static final Map<String, Limit> LIMITS = Map.of(
            "/api/v1/auth/login", new Limit(10, Duration.ofSeconds(60)),
            "/api/v1/auth/forgot-password", new Limit(5, Duration.ofSeconds(300)),
            "/api/v1/auth/register", new Limit(3, Duration.ofSeconds(3600)));

    private final boolean enabled;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    @Autowired
    public RateLimitFilter(
            @Value("${app.security.rate-limit.enabled:true}") boolean enabled) {
        this.enabled = enabled;
    }


    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        if (!enabled || !"POST".equalsIgnoreCase(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }
        String path = request.getRequestURI();
        Limit limit = LIMITS.get(path);
        if (limit == null) {
            filterChain.doFilter(request, response);
            return;
        }

        String key = clientIp(request) + "|" + path;
        Window window = windows.computeIfAbsent(
                key, ignored -> new Window(Instant.now(), 0));
        long retryAfter = window.tryAcquire(limit);
        if (retryAfter > 0) {
            response.setStatus(429);
            response.setHeader("Retry-After", Long.toString(retryAfter));
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.getWriter().write(
                    "{\"code\":\"RATE_LIMITED\",\"message\":\"Too many requests. Retry later.\","
                            + "\"correlationId\":\"" + CorrelationIdFilter.currentRequestId() + "\"}");
            return;
        }
        filterChain.doFilter(request, response);
    }

    private String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }

    public void reset() {
        windows.clear();
    }

    private record Limit(int limit, Duration window) {
    }

    /**
     * Synchronized fixed window. tryAcquire returns 0 when the request is
     * allowed, otherwise the number of seconds until the window resets.
     */
    private static final class Window {
        private Instant startedAt;
        private int count;

        private Window(Instant startedAt, int count) {
            this.startedAt = startedAt;
            this.count = count;
        }

        private synchronized long tryAcquire(Limit limit) {
            Instant now = Instant.now();
            if (now.isAfter(startedAt.plus(limit.window()))) {
                startedAt = now;
                count = 0;
            }
            if (count >= limit.limit()) {
                return Math.max(1, Duration.between(now, startedAt.plus(limit.window()))
                        .getSeconds());
            }
            count++;
            return 0;
        }
    }
}

package com.vrevium.hris.security;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Resolves the client IP for network restrictions using the same trusted-proxy
 * rule as the rate limiter (PA-03): the socket peer address unless it is a
 * configured trusted proxy, in which case the right-most untrusted
 * X-Forwarded-For hop is used.
 */
@Component
public class ClientIpResolver {

    private final Set<String> trustedProxies;

    public ClientIpResolver(
            @Value("${app.security.rate-limit.trusted-proxies:}") String trustedProxies) {
        this.trustedProxies = Arrays.stream(
                        trustedProxies == null ? new String[0] : trustedProxies.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
    }

    public String resolve(HttpServletRequest request) {
        String remoteAddr = request.getRemoteAddr();
        if (!trustedProxies.contains(remoteAddr)) {
            return remoteAddr;
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded == null || forwarded.isBlank()) {
            return remoteAddr;
        }
        List<String> hops = Arrays.stream(forwarded.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .toList();
        for (int i = hops.size() - 1; i >= 0; i--) {
            String hop = hops.get(i);
            if (!trustedProxies.contains(hop)) {
                return hop;
            }
        }
        return hops.isEmpty() ? remoteAddr : hops.get(0);
    }
}

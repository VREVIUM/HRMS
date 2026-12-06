package com.vrevium.hris.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

class RateLimitFilterTest {

    @Test
    void loginAllowsTenRequestsThenReturns429WithRetryAfter() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(true);
        for (int i = 0; i < 10; i++) {
            MockHttpServletResponse response = attempt(filter, "/api/v1/auth/login");
            assertThat(response.getStatus()).isEqualTo(200);
        }
        MockHttpServletResponse blocked = attempt(filter, "/api/v1/auth/login");
        assertThat(blocked.getStatus()).isEqualTo(429);
        assertThat(blocked.getHeader("Retry-After")).isNotNull();
        assertThat(blocked.getContentAsString()).contains("RATE_LIMITED");
    }

    @Test
    void forgotPasswordLimitIsFivePerWindow() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(true);
        for (int i = 0; i < 5; i++) {
            assertThat(attempt(filter, "/api/v1/auth/forgot-password").getStatus())
                    .isEqualTo(200);
        }
        assertThat(attempt(filter, "/api/v1/auth/forgot-password").getStatus())
                .isEqualTo(429);
    }

    @Test
    void registerLimitIsThreePerWindow() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(true);
        for (int i = 0; i < 3; i++) {
            assertThat(attempt(filter, "/api/v1/auth/register").getStatus())
                    .isEqualTo(200);
        }
        assertThat(attempt(filter, "/api/v1/auth/register").getStatus())
                .isEqualTo(429);
    }

    @Test
    void disabledFilterNeverBlocks() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(false);
        for (int i = 0; i < 25; i++) {
            assertThat(attempt(filter, "/api/v1/auth/login").getStatus())
                    .isEqualTo(200);
        }
    }

    private MockHttpServletResponse attempt(RateLimitFilter filter, String path)
            throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", path);
        request.setRemoteAddr("203.0.113.10");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response;
    }
}

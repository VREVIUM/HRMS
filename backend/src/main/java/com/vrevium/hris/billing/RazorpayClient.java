package com.vrevium.hris.billing;

import com.vrevium.hris.exception.BusinessException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Thin Razorpay REST client using TEST keys from the environment. Keys are
 * used only in the Basic auth header and are never logged or returned.
 */
@Component
public class RazorpayClient {

    private static final Logger log = LoggerFactory.getLogger(RazorpayClient.class);

    private final BillingProperties properties;

    public RazorpayClient(BillingProperties properties) {
        this.properties = properties;
    }

    public String createOrder(UUID localOrderId, long amountPaise, String notesPlanCode) {
        return createOrder(localOrderId, amountPaise, notesPlanCode, null);
    }

    public String createOrder(UUID localOrderId, long amountPaise, String notesPlanCode,
                              String bookMode) {
        if (!properties.razorpayConfigured()) {
            throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "GATEWAY_NOT_CONFIGURED",
                    "Payment gateway keys are not configured");
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("amount", amountPaise);
        payload.put("currency", "INR");
        payload.put("receipt", localOrderId.toString().replace("-", "").substring(0, 30));
        Map<String, Object> notes = new LinkedHashMap<>();
        notes.put("planCode", notesPlanCode == null ? "" : notesPlanCode);
        if (bookMode != null && !bookMode.isBlank()) {
            notes.put("book_mode", bookMode);
        }
        payload.put("notes", notes);
        try {
            Map<?, ?> response = client().post()
                    .uri("/orders")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(Map.class);
            Object id = response == null ? null : response.get("id");
            if (id == null || id.toString().isBlank()) {
                throw new IllegalStateException("Missing order id");
            }
            return id.toString();
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Razorpay order creation failed: {}", ex.getClass().getSimpleName());
            throw new BusinessException(HttpStatus.BAD_GATEWAY, "GATEWAY_ERROR",
                    "Unable to create the payment order with the gateway");
        }
    }

    public Map<String, Object> fetchPayment(String paymentId) {
        if (!properties.razorpayConfigured()) {
            throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "GATEWAY_NOT_CONFIGURED",
                    "Payment gateway keys are not configured");
        }
        try {
            Map<?, ?> response = client().get()
                    .uri("/payments/{id}", paymentId)
                    .retrieve()
                    .body(Map.class);
            if (response == null) {
                throw new IllegalStateException("Empty payment response");
            }
            Map<String, Object> result = new LinkedHashMap<>();
            response.forEach((key, value) -> result.put(String.valueOf(key), value));
            return result;
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Razorpay payment lookup failed: {}", ex.getClass().getSimpleName());
            throw new BusinessException(HttpStatus.BAD_GATEWAY, "GATEWAY_ERROR",
                    "Unable to verify the payment with the gateway");
        }
    }

    public List<Map<String, Object>> fetchOrderPayments(String orderId) {
        if (!properties.razorpayConfigured()) {
            throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "GATEWAY_NOT_CONFIGURED",
                    "Payment gateway keys are not configured");
        }
        try {
            Map<?, ?> response = client().get()
                    .uri("/orders/{id}/payments", orderId)
                    .retrieve()
                    .body(Map.class);
            Object items = response == null ? null : response.get("items");
            if (!(items instanceof List<?> list)) {
                return List.of();
            }
            List<Map<String, Object>> result = new java.util.ArrayList<>();
            for (Object item : list) {
                if (item instanceof Map<?, ?> map) {
                    Map<String, Object> copy = new LinkedHashMap<>();
                    map.forEach((key, value) -> copy.put(String.valueOf(key), value));
                    result.add(copy);
                }
            }
            return result;
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Razorpay order payment lookup failed: {}", ex.getClass().getSimpleName());
            throw new BusinessException(HttpStatus.BAD_GATEWAY, "GATEWAY_ERROR",
                    "Unable to reconcile the payment with the gateway");
        }
    }

    public List<Map<String, Object>> fetchPaymentRefunds(String paymentId) {
        if (!properties.razorpayConfigured()) {
            throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "GATEWAY_NOT_CONFIGURED",
                    "Payment gateway keys are not configured");
        }
        try {
            Map<?, ?> response = client().get()
                    .uri("/payments/{id}/refunds", paymentId)
                    .retrieve()
                    .body(Map.class);
            Object items = response == null ? null : response.get("items");
            if (!(items instanceof List<?> list)) {
                return List.of();
            }
            List<Map<String, Object>> result = new java.util.ArrayList<>();
            for (Object item : list) {
                if (item instanceof Map<?, ?> map) {
                    Map<String, Object> copy = new LinkedHashMap<>();
                    map.forEach((key, value) -> copy.put(String.valueOf(key), value));
                    result.add(copy);
                }
            }
            return result;
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Razorpay refund lookup failed: {}", ex.getClass().getSimpleName());
            throw new BusinessException(HttpStatus.BAD_GATEWAY, "GATEWAY_ERROR",
                    "Unable to reconcile refunds with the gateway");
        }
    }

    public List<Map<String, Object>> fetchSettlements(long fromEpochSeconds, long toEpochSeconds) {
        if (!properties.razorpayConfigured()) {
            throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "GATEWAY_NOT_CONFIGURED",
                    "Payment gateway keys are not configured");
        }
        try {
            Map<?, ?> response = client().get()
                    .uri(uriBuilder -> uriBuilder.path("/settlements")
                            .queryParam("from", fromEpochSeconds)
                            .queryParam("to", toEpochSeconds)
                            .queryParam("count", 100)
                            .build())
                    .retrieve()
                    .body(Map.class);
            Object items = response == null ? null : response.get("items");
            if (!(items instanceof List<?> list)) {
                return List.of();
            }
            List<Map<String, Object>> result = new java.util.ArrayList<>();
            for (Object item : list) {
                if (item instanceof Map<?, ?> map) {
                    Map<String, Object> copy = new LinkedHashMap<>();
                    map.forEach((key, value) -> copy.put(String.valueOf(key), value));
                    result.add(copy);
                }
            }
            return result;
        } catch (BusinessException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Razorpay settlement lookup failed: {}", ex.getClass().getSimpleName());
            throw new BusinessException(HttpStatus.BAD_GATEWAY, "GATEWAY_ERROR",
                    "Unable to reconcile settlements with the gateway");
        }
    }

    public void refundPayment(String paymentId, long amountPaise) {
        refundPayment(paymentId, amountPaise, null);
    }

    /** Idempotent gateway refund. Returns the gateway refund id when configured. */
    public String refundPayment(String paymentId, long amountPaise, String idempotencyKey) {
        if (!properties.razorpayConfigured()) {
            return null;
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("amount", amountPaise);
        payload.put("speed", "normal");
        try {
            var request = client().post()
                    .uri("/payments/{id}/refund", paymentId)
                    .contentType(MediaType.APPLICATION_JSON);
            if (idempotencyKey != null && !idempotencyKey.isBlank()) {
                request = request.header("X-Razorpay-Idempotency-Key", idempotencyKey);
            }
            Map<?, ?> response = request.body(payload).retrieve().body(Map.class);
            Object id = response == null ? null : response.get("id");
            return id == null ? null : id.toString();
        } catch (Exception ex) {
            log.warn("Razorpay refund failed: {}", ex.getClass().getSimpleName());
            throw new BusinessException(HttpStatus.BAD_GATEWAY, "GATEWAY_REFUND_FAILED",
                    "Unable to refund the payment with the gateway");
        }
    }

    public static long asPaise(Object value) {
        if (value instanceof Number number) {
            return number.longValue();
        }
        if (value == null) {
            return 0L;
        }
        return new BigDecimal(value.toString()).longValue();
    }

    private RestClient client() {
        String auth = properties.getRazorpayKeyId() + ":" + properties.getRazorpayKeySecret();
        String encoded = Base64.getEncoder().encodeToString(auth.getBytes(StandardCharsets.UTF_8));
        return RestClient.builder()
                .baseUrl(properties.getRazorpayApiBase())
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Basic " + encoded)
                .build();
    }
}

package com.vrevium.hris.audit.service;

import com.vrevium.hris.audit.dto.AuditEventResponse;
import com.vrevium.hris.audit.entity.AuditEvent;
import com.vrevium.hris.audit.repository.AuditEventRepository;
import com.vrevium.hris.common.dto.PageResponse;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.PlatformAdminTransactionCallback;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.repository.TenantUserRepository;
import jakarta.persistence.criteria.Predicate;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.MDC;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Records append-only audit events (D-54).
 *
 * <p>Every call made from a state-changing service runs in that service's
 * transaction. The insert therefore commits with the business write and rolls
 * back with it; a failed audit insert fails the business operation.</p>
 *
 * <p>Safe metadata is filtered: credential, token, contact and address-like
 * keys never reach the database. Callers should still pass the smallest useful
 * snapshot.</p>
 */
@Service
public class AuditService {

    private static final int MAX_METADATA_VALUE_LENGTH = 500;
    private static final Set<String> FORBIDDEN_METADATA_KEYS = Set.of(
            "password",
            "passwordhash",
            "password_hash",
            "token",
            "accesstoken",
            "refreshtoken",
            "authorization",
            "cookie",
            "secret",
            "email",
            "personalemail",
            "officialemail",
            "contactnumber",
            "phone",
            "phonenumber",
            "address",
            "addressline1",
            "addressline2",
            "dateofbirth",
            "salary",
            "aadhaar",
            "pan",
            "tokenhash",
            "rawtoken"
    );

    private final AuditEventRepository repository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final PlatformAdminTransactionCallback platformAdminCallback;
    private final TenantUserRepository tenantUserRepository;

    public AuditService(
            AuditEventRepository repository,
            TenantAwareTransactionCallback transactionCallback,
            PlatformAdminTransactionCallback platformAdminCallback,
            TenantUserRepository tenantUserRepository) {
        this.repository = repository;
        this.transactionCallback = transactionCallback;
        this.platformAdminCallback = platformAdminCallback;
        this.tenantUserRepository = tenantUserRepository;
    }

    /**
     * Records an event for the current authenticated actor. Tenant users write
     * tenant events; platform administrators write platform events.
     */
    public void record(
            String action,
            String entityType,
            UUID entityId,
            Map<String, Object> metadata) {
        AuthenticatedUser principal = currentPrincipal();
        if (principal == null) {
            throw new IllegalStateException(
                    "AuditService.record requires an authenticated actor; use recordSystem or recordPlatformTenantEvent");
        }
        if (principal.tenantId() != null) {
            save(principal.tenantId(), principal.userId(), AuditEvent.ACTOR_USER,
                    action, entityType, entityId, metadata);
        } else {
            // Platform events live behind the platform-admin RLS policy (V27),
            // so the write must opt in transaction-locally.
            platformAdminCallback.execute(() -> {
                save(null, principal.userId(), AuditEvent.ACTOR_PLATFORM_ADMIN,
                        action, entityType, entityId, metadata);
                return null;
            });
        }
    }

    /**
     * Records a scheduled/system event in the same transaction as the batch
     * work. The actor is never a human user.
     */
    public void recordSystem(
            UUID tenantId,
            String action,
            String entityType,
            UUID entityId,
            Map<String, Object> metadata) {
        save(tenantId, null, AuditEvent.ACTOR_SYSTEM,
                action, entityType, entityId, metadata);
    }

    /**
     * Records a platform administrator action against a specific tenant, for
     * example suspending or activating that tenant. The row is a tenant event
     * because it belongs to the tenant's history, while the actor type records
     * that a platform administrator performed it.
     */
    public void recordPlatformTenantEvent(
            UUID tenantId,
            UUID platformAdminUserId,
            String action,
            String entityType,
            UUID entityId,
            Map<String, Object> metadata) {
        save(tenantId, platformAdminUserId, AuditEvent.ACTOR_PLATFORM_ADMIN,
                action, entityType, entityId, metadata);
    }

    /**
     * Records an authentication event from a pre-authentication flow where no
     * SecurityContext principal exists yet (WF-AUTH-001). A tenant id writes a
     * tenant row (the caller must be inside a tenant transaction); a null
     * tenant id writes a platform-scoped row. The identifier is passed as a
     * keyed hash, never as a readable address.
     */
    public void recordAuthEvent(
            UUID tenantId,
            UUID actorUserId,
            String action,
            String entityType,
            UUID entityId,
            Map<String, Object> metadata) {
        if (tenantId == null) {
            platformAdminCallback.execute(() -> {
                String actorType = actorUserId == null
                        ? AuditEvent.ACTOR_SYSTEM
                        : AuditEvent.ACTOR_PLATFORM_ADMIN;
                save(null, actorUserId, actorType, action, entityType, entityId, metadata);
                return null;
            });
            return;
        }
        String actorType = actorUserId == null
                ? AuditEvent.ACTOR_SYSTEM
                : AuditEvent.ACTOR_USER;
        save(tenantId, actorUserId, actorType, action, entityType, entityId, metadata);
    }

    /**
     * Records a platform-scoped event (tenant_id IS NULL) for a platform
     * administrator action such as suspending or activating a tenant. WF-TENANT-002:
     * platform operators need these rows in the platform audit view.
     */
    public void recordPlatformEvent(
            UUID platformAdminUserId,
            String action,
            String entityType,
            UUID entityId,
            Map<String, Object> metadata) {
        // WF-TENANT-002 / VERIFY-B1-01: the platform policy (V27) requires the
        // transaction-local platform flag before a tenant_id IS NULL row can be
        // inserted, including when called from inside a tenant transaction
        // (for example tenant suspend/activate). The flag clears at commit.
        platformAdminCallback.execute(() -> {
            save(null, platformAdminUserId, AuditEvent.ACTOR_PLATFORM_ADMIN,
                    action, entityType, entityId, metadata);
            return null;
        });
    }

    /**
     * Records a platform-scoped event caused by a scheduled system job rather
     * than a human platform administrator. The row is visible in the platform
     * audit view with the System actor label.
     */
    public void recordPlatformSystemEvent(
            String action,
            String entityType,
            UUID entityId,
            Map<String, Object> metadata) {
        platformAdminCallback.execute(() -> {
            save(null, null, AuditEvent.ACTOR_SYSTEM, action, entityType, entityId, metadata);
            return null;
        });
    }

    /** Tenant viewer: explicit tenant filter is part of the query, not only RLS. */
    public PageResponse<AuditEventResponse> tenantEvents(
            UUID tenantId,
            String action,
            String entityType,
            UUID entityId,
            Instant from,
            Instant to,
            Pageable pageable) {
        Specification<AuditEvent> specification = (root, query, builder) -> {
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(builder.equal(root.get("tenantId"), tenantId));
            if (hasText(action)) {
                predicates.add(builder.equal(root.get("action"), action.trim().toUpperCase(Locale.ROOT)));
            }
            if (hasText(entityType)) {
                predicates.add(builder.equal(
                        root.get("entityType"), entityType.trim().toUpperCase(Locale.ROOT)));
            }
            if (entityId != null) {
                predicates.add(builder.equal(root.get("entityId"), entityId));
            }
            if (from != null) {
                predicates.add(builder.greaterThanOrEqualTo(root.get("occurredAt"), from));
            }
            if (to != null) {
                predicates.add(builder.lessThanOrEqualTo(root.get("occurredAt"), to));
            }
            return builder.and(predicates.toArray(Predicate[]::new));
        };
        // RLS requires app.tenant_id on the reading connection. Reads from the
        // controller arrive outside a tenant transaction, so establish one for
        // the duration of the query; writes already inherit the business
        // transaction.
        return transactionCallback.executeInTenant(tenantId, () -> {
            Page<AuditEvent> page = repository.findAll(specification, pageable);
            return PageResponse.of(page, page.getContent().stream()
                    .map(this::toResponse)
                    .toList());
        });
    }

    /** Platform viewer: only tenant_id IS NULL rows. */
    public PageResponse<AuditEventResponse> platformEvents(
            Instant from, Instant to, Pageable pageable) {
        Specification<AuditEvent> specification = (root, query, builder) -> {
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(builder.isNull(root.get("tenantId")));
            if (from != null) {
                predicates.add(builder.greaterThanOrEqualTo(root.get("occurredAt"), from));
            }
            if (to != null) {
                predicates.add(builder.lessThanOrEqualTo(root.get("occurredAt"), to));
            }
            return builder.and(predicates.toArray(Predicate[]::new));
        };
        // The platform policy only exposes tenant_id IS NULL rows when the
        // session opted in; a tenant session never sets this flag.
        return platformAdminCallback.execute(() -> {
            Page<AuditEvent> page = repository.findAll(specification, pageable);
            return PageResponse.of(page, page.getContent().stream()
                    .map(this::toResponse)
                    .toList());
        });
    }

    private void save(
            UUID tenantId,
            UUID actorUserId,
            String actorType,
            String action,
            String entityType,
            UUID entityId,
            Map<String, Object> metadata) {
        RequestInfo request = requestInfo();
        repository.save(new AuditEvent(
                tenantId,
                actorUserId,
                actorType,
                action,
                entityType,
                entityId,
                request.requestId(),
                request.ipAddress(),
                request.userAgent(),
                sanitizeMetadata(metadata)));
    }

    private AuditEventResponse toResponse(AuditEvent event) {
        return new AuditEventResponse(
                event.getAuditId(),
                event.getTenantId(),
                event.getActorUserId(),
                event.getActorType(),
                actorName(event),
                event.getAction(),
                event.getEntityType(),
                event.getEntityId(),
                event.getRequestId(),
                event.getIpAddress(),
                event.getUserAgent(),
                event.getSafeMetadata(),
                event.getOccurredAt());
    }

    private String actorName(AuditEvent event) {
        if (AuditEvent.ACTOR_SYSTEM.equals(event.getActorType())) {
            return "System";
        }
        if (AuditEvent.ACTOR_PLATFORM_ADMIN.equals(event.getActorType())) {
            return "Platform Administrator";
        }
        if (event.getActorUserId() == null) {
            return null;
        }
        return tenantUserRepository.findById(event.getActorUserId())
                .map(user -> user.getDisplayName())
                .orElse(null);
    }

    /**
     * Removes credential, token, contact and address fields and truncates long
     * values. Nested maps are filtered recursively. A null input becomes an
     * empty map so the column is consistently JSONB.
     */
    public static Map<String, Object> sanitizeMetadata(Map<String, Object> metadata) {
        Map<String, Object> sanitized = new LinkedHashMap<>();
        if (metadata == null) {
            return sanitized;
        }
        metadata.forEach((key, value) -> {
            if (key == null || isForbiddenKey(key)) {
                return;
            }
            Object safeValue = safeValue(value);
            if (safeValue != null) {
                sanitized.put(key, safeValue);
            }
        });
        return sanitized;
    }

    private static boolean isForbiddenKey(String key) {
        String normalized = key.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "");
        if (FORBIDDEN_METADATA_KEYS.contains(normalized)) {
            return true;
        }
        return normalized.contains("password")
                || normalized.contains("token")
                || normalized.contains("secret")
                || normalized.contains("email")
                || normalized.contains("phone")
                || normalized.contains("address");
    }

    private static Object safeValue(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Map<?, ?> nested) {
            Map<String, Object> filteredNested = new LinkedHashMap<>();
            nested.forEach((key, nestedValue) -> {
                if (key != null && !isForbiddenKey(key.toString())) {
                    Object safeNested = safeValue(nestedValue);
                    if (safeNested != null) {
                        filteredNested.put(key.toString(), safeNested);
                    }
                }
            });
            return filteredNested;
        }
        if (value instanceof Iterable<?> iterable) {
            List<Object> safeValues = new ArrayList<>();
            for (Object item : iterable) {
                Object safeItem = safeValue(item);
                if (safeItem != null) {
                    safeValues.add(safeItem);
                }
            }
            return safeValues;
        }
        String text = value.toString();
        return text.length() <= MAX_METADATA_VALUE_LENGTH
                ? text
                : text.substring(0, MAX_METADATA_VALUE_LENGTH);
    }

    private AuthenticatedUser currentPrincipal() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof AuthenticatedUser user) {
            return user;
        }
        return null;
    }

    private RequestInfo requestInfo() {
        String requestId = MDC.get("requestId");
        if (requestId == null || requestId.isBlank()) {
            requestId = MDC.get("request_id");
        }
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes)) {
            return new RequestInfo(requestId, null, null);
        }
        HttpServletRequest request = attributes.getRequest();
        if (requestId == null || requestId.isBlank()) {
            requestId = request.getHeader("X-Request-Id");
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        String ip = forwarded == null || forwarded.isBlank()
                ? request.getRemoteAddr()
                : forwarded.split(",")[0].trim();
        String userAgent = request.getHeader("User-Agent");
        return new RequestInfo(limit(requestId, 100), limit(ip, 45), limit(userAgent, 500));
    }

    private static String limit(String value, int max) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.length() <= max ? value : value.substring(0, max);
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private record RequestInfo(String requestId, String ipAddress, String userAgent) {
    }
}

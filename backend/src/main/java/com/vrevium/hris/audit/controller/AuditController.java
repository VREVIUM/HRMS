package com.vrevium.hris.audit.controller;

import com.vrevium.hris.audit.dto.AuditEventResponse;
import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.common.dto.PageResponse;
import com.vrevium.hris.security.AuthenticatedUser;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.UUID;

/**
 * Audit reads. The tenant endpoint requires AUDIT_LOG_READ (TENANT_ADMIN,
 * HR_ADMIN). The platform endpoint requires the PLATFORM_ADMIN role and only
 * returns platform events. Neither audience can read the other's rows (D-55).
 */
@RestController
@RequestMapping("/api/v1")
public class AuditController {

    private static final int MAX_PAGE_SIZE = 100;

    private final AuditService auditService;
    private final AuditActor auditActor;

    public AuditController(AuditService auditService, AuditActor auditActor) {
        this.auditService = auditService;
        this.auditActor = auditActor;
    }

    @GetMapping("/audit/events")
    @PreAuthorize("hasAuthority('AUDIT_LOG_READ')")
    public PageResponse<AuditEventResponse> tenantEvents(
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String entityType,
            @RequestParam(required = false) UUID entityId,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return auditService.tenantEvents(
                tenantId, action, entityType, entityId, from, to, pageable(page, size));
    }

    @GetMapping("/platform/audit/events")
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public PageResponse<AuditEventResponse> platformEvents(
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return auditService.platformEvents(from, to, pageable(page, size));
    }

    private Pageable pageable(int page, int size) {
        int safeSize = Math.max(1, Math.min(size, MAX_PAGE_SIZE));
        return PageRequest.of(Math.max(0, page), safeSize,
                Sort.by(Sort.Direction.DESC, "occurredAt"));
    }
}

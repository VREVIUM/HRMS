package com.vrevium.hris.audit.controller;

import com.vrevium.hris.audit.dto.AuditEventResponse;
import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.common.dto.PageResponse;
import com.vrevium.hris.security.AuthenticatedUser;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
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
    private static final int EXPORT_ROW_CAP = 5000;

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

    @GetMapping("/audit/events/export")
    @PreAuthorize("hasAuthority('AUDIT_LOG_READ')")
    public ResponseEntity<byte[]> exportTenantEvents(
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String entityType,
            @RequestParam(required = false) UUID entityId,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        // WF-AUDIT-005: bounded export of the same filtered tenant feed.
        List<AuditEventResponse> events = auditService.tenantEvents(
                        tenantId, action, entityType, entityId, from, to,
                        PageRequest.of(0, EXPORT_ROW_CAP, Sort.by(Sort.Direction.DESC, "occurredAt")))
                .content();
        StringBuilder csv = new StringBuilder(
                "auditId,occurredAt,actorType,actorUserId,actorName,action,entityType,entityId,requestId,safeMetadata\n");
        for (AuditEventResponse event : events) {
            csv.append(csvValue(event.auditId())).append(',')
                    .append(csvValue(event.occurredAt())).append(',')
                    .append(csvValue(event.actorType())).append(',')
                    .append(csvValue(event.actorUserId())).append(',')
                    .append(csvValue(event.actorName())).append(',')
                    .append(csvValue(event.action())).append(',')
                    .append(csvValue(event.entityType())).append(',')
                    .append(csvValue(event.entityId())).append(',')
                    .append(csvValue(event.requestId())).append(',')
                    .append(csvValue(json(event.safeMetadata()))).append('\n');
        }
        byte[] body = csv.toString().getBytes(StandardCharsets.UTF_8);
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"audit-events.csv\"")
                .body(body);
    }

    private static String csvValue(Object value) {
        if (value == null) {
            return "";
        }
        String text = value.toString();
        if (text.contains(",") || text.contains("\"") || text.contains("\n")) {
            return "\"" + text.replace("\"", "\"\"") + "\"";
        }
        return text;
    }

    private static String json(Map<String, Object> metadata) {
        if (metadata == null || metadata.isEmpty()) {
            return "";
        }
        try {
            return new com.fasterxml.jackson.databind.ObjectMapper()
                    .writeValueAsString(metadata);
        } catch (com.fasterxml.jackson.core.JsonProcessingException exception) {
            return metadata.toString();
        }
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

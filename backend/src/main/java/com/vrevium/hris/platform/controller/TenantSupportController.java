package com.vrevium.hris.platform.controller;

import com.vrevium.hris.platform.dto.PlatformSupportDtos.AnnouncementResponse;
import com.vrevium.hris.platform.dto.PlatformSupportDtos.SupportRequestCreate;
import com.vrevium.hris.platform.dto.PlatformSupportDtos.SupportRequestResponse;
import com.vrevium.hris.platform.service.PlatformSupportService;
import com.vrevium.hris.security.AuthenticatedUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Tenant-facing view of announcements and tenant-created support requests.
 */
@RestController
@RequestMapping("/api/v1/tenant")
public class TenantSupportController {

    private final PlatformSupportService service;

    public TenantSupportController(PlatformSupportService service) {
        this.service = service;
    }

    @GetMapping("/announcements")
    @PreAuthorize("isAuthenticated()")
    public List<AnnouncementResponse> announcements(@AuthenticationPrincipal AuthenticatedUser principal) {
        return service.announcementsForTenant(principal.tenantId());
    }

    @GetMapping("/support-requests")
    @PreAuthorize("isAuthenticated()")
    public List<SupportRequestResponse> supportRequests(@AuthenticationPrincipal AuthenticatedUser principal) {
        return service.listSupportRequests(null, principal.tenantId());
    }

    @PostMapping("/support-requests")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("isAuthenticated()")
    public SupportRequestResponse createSupportRequest(
            @Valid @RequestBody SupportRequestCreate request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.createSupportRequest(request, principal.userId(), principal.tenantId());
    }
}

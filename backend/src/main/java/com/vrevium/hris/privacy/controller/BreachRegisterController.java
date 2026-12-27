package com.vrevium.hris.privacy.controller;

import com.vrevium.hris.security.PlatformRoles;
import com.vrevium.hris.privacy.dto.BreachDtos.BreachIncidentResponse;
import com.vrevium.hris.privacy.dto.BreachDtos.CreateBreachRequest;
import com.vrevium.hris.privacy.dto.BreachDtos.UpdateBreachRequest;
import com.vrevium.hris.privacy.service.BreachRegisterService;
import com.vrevium.hris.security.AuthenticatedUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class BreachRegisterController {

    private final BreachRegisterService service;

    public BreachRegisterController(BreachRegisterService service) {
        this.service = service;
    }

    @PostMapping("/privacy/breach-incidents")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('BREACH_REGISTER_MANAGE')")
    public BreachIncidentResponse createTenantIncident(
            @Valid @RequestBody CreateBreachRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.createTenantIncident(request, principal);
    }

    @GetMapping("/privacy/breach-incidents")
    @PreAuthorize("hasAuthority('BREACH_REGISTER_MANAGE')")
    public List<BreachIncidentResponse> listTenantIncidents(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.listTenantIncidents(principal);
    }

    @GetMapping("/privacy/breach-incidents/{incidentId}")
    @PreAuthorize("hasAuthority('BREACH_REGISTER_MANAGE')")
    public BreachIncidentResponse getTenantIncident(
            @PathVariable UUID incidentId,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.getTenantIncident(incidentId, principal);
    }

    @PatchMapping("/privacy/breach-incidents/{incidentId}")
    @PreAuthorize("hasAuthority('BREACH_REGISTER_MANAGE')")
    public BreachIncidentResponse updateTenantIncident(
            @PathVariable UUID incidentId,
            @Valid @RequestBody UpdateBreachRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.updateTenantIncident(incidentId, request, principal);
    }

    @PostMapping("/platform/privacy/breach-incidents")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize(PlatformRoles.HAS_ANY_PLATFORM_ROLE)
    public BreachIncidentResponse createPlatformIncident(
            @Valid @RequestBody CreateBreachRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.createPlatformIncident(request, principal);
    }

    @GetMapping("/platform/privacy/breach-incidents")
    @PreAuthorize(PlatformRoles.HAS_ANY_PLATFORM_ROLE)
    public List<BreachIncidentResponse> listPlatformIncidents(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.listPlatformIncidents(principal);
    }

    @GetMapping("/platform/privacy/breach-incidents/{incidentId}")
    @PreAuthorize(PlatformRoles.HAS_ANY_PLATFORM_ROLE)
    public BreachIncidentResponse getPlatformIncident(
            @PathVariable UUID incidentId,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.getPlatformIncident(incidentId, principal);
    }

    @PatchMapping("/platform/privacy/breach-incidents/{incidentId}")
    @PreAuthorize(PlatformRoles.HAS_ANY_PLATFORM_ROLE)
    public BreachIncidentResponse updatePlatformIncident(
            @PathVariable UUID incidentId,
            @Valid @RequestBody UpdateBreachRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.updatePlatformIncident(incidentId, request, principal);
    }
}

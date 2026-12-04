package com.vrevium.hris.org.controller;

import com.vrevium.hris.org.dto.OrganizationProfileResponse;
import com.vrevium.hris.org.dto.OrganizationProfileUpdateRequest;
import com.vrevium.hris.org.service.OrganizationProfileService;
import com.vrevium.hris.security.AuthenticatedUser;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/org/profile")
public class OrganizationProfileController {

    private final OrganizationProfileService organizationProfileService;

    public OrganizationProfileController(OrganizationProfileService organizationProfileService) {
        this.organizationProfileService = organizationProfileService;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('ORG_PROFILE_READ')")
    public OrganizationProfileResponse get(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return organizationProfileService.get(principal);
    }

    @PutMapping
    @PreAuthorize("hasAuthority('ORG_PROFILE_WRITE')")
    public OrganizationProfileResponse update(
            @Valid @RequestBody OrganizationProfileUpdateRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return organizationProfileService.update(request, principal);
    }
}

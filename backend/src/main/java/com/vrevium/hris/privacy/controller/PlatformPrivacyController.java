package com.vrevium.hris.privacy.controller;

import com.vrevium.hris.security.PlatformRoles;
import com.vrevium.hris.privacy.dto.PrivacyDtos.PrivacyNoticeCatalogResponse;
import com.vrevium.hris.privacy.dto.PrivacyDtos.PrivacyNoticeResponse;
import com.vrevium.hris.privacy.dto.PrivacyDtos.PublishPrivacyNoticeRequest;
import com.vrevium.hris.privacy.service.PrivacyService;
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

@RestController
@RequestMapping("/api/v1/platform/privacy")
@PreAuthorize(PlatformRoles.HAS_ANY_PLATFORM_ROLE)
public class PlatformPrivacyController {

    private final PrivacyService privacyService;

    public PlatformPrivacyController(PrivacyService privacyService) {
        this.privacyService = privacyService;
    }

    @GetMapping("/notices")
    public PrivacyNoticeCatalogResponse catalog(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return privacyService.platformCatalog(principal);
    }

    @PostMapping("/notices")
    @ResponseStatus(HttpStatus.CREATED)
    public PrivacyNoticeResponse publish(
            @Valid @RequestBody PublishPrivacyNoticeRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return privacyService.publishPlatformNotice(principal, request);
    }
}

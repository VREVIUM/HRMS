package com.vrevium.hris.platform.controller;

import com.vrevium.hris.security.PlatformRoles;
import com.vrevium.hris.platform.service.PlatformMasterBroadcastService;
import com.vrevium.hris.security.AuthenticatedUser;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/platform/masters")
@PreAuthorize(PlatformRoles.HAS_ANY_PLATFORM_ROLE)
public class PlatformMasterBroadcastController {

    private final PlatformMasterBroadcastService broadcastService;

    public PlatformMasterBroadcastController(PlatformMasterBroadcastService broadcastService) {
        this.broadcastService = broadcastService;
    }

    @PostMapping("/{master}/broadcast")
    public Map<String, Object> broadcast(
            @PathVariable String master,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "false") boolean dryRun,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return broadcastService.broadcast(master, principal.userId(), dryRun);
    }
}

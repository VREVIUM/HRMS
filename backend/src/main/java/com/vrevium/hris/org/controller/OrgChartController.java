package com.vrevium.hris.org.controller;

import com.vrevium.hris.org.dto.OrgDepthDtos.OrgChartNode;
import com.vrevium.hris.org.service.OrgChartService;
import com.vrevium.hris.security.AuthenticatedUser;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/org/chart")
public class OrgChartController {

    private final OrgChartService orgChartService;

    public OrgChartController(OrgChartService orgChartService) {
        this.orgChartService = orgChartService;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('ORG_CHART_READ')")
    public List<OrgChartNode> chart(@RequestParam(required = false) UUID rootEmployeeId,
                                    @AuthenticationPrincipal AuthenticatedUser principal) {
        return orgChartService.chart(rootEmployeeId, principal);
    }
}

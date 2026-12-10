package com.vrevium.hris.lev.controller;

import com.vrevium.hris.lev.dto.MaternityPaternityPolicyRequest;
import com.vrevium.hris.lev.dto.MaternityPaternityPolicyResponse;
import com.vrevium.hris.lev.service.MaternityPaternityPolicyService;
import com.vrevium.hris.security.AuthenticatedUser;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/leave/policies/maternity-paternity")
public class MaternityPaternityPolicyController {

    private final MaternityPaternityPolicyService service;

    public MaternityPaternityPolicyController(MaternityPaternityPolicyService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('LEAVE_POLICY_READ')")
    public List<MaternityPaternityPolicyResponse> list(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.list(principal);
    }

    @PutMapping
    @PreAuthorize("hasAuthority('LEAVE_POLICY_WRITE')")
    public MaternityPaternityPolicyResponse upsert(
            @Valid @RequestBody MaternityPaternityPolicyRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return service.upsert(request, principal);
    }
}

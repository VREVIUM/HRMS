package com.vrevium.hris.org.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.common.dto.PageResponse;
import com.vrevium.hris.org.dto.BranchRequest;
import com.vrevium.hris.org.dto.BranchResponse;
import com.vrevium.hris.org.dto.OrgStatusUpdateRequest;
import com.vrevium.hris.org.entity.Branch;
import com.vrevium.hris.org.mapper.OrgMapper;
import com.vrevium.hris.org.repository.BranchRepository;
import com.vrevium.hris.org.validation.OrgValidation;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.UUID;

@Service
public class BranchService {

    private final BranchRepository branchRepository;
    private final OrgReferenceGuard referenceGuard;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;

    public BranchService(
            BranchRepository branchRepository,
            OrgReferenceGuard referenceGuard,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor,
            AuditService auditService) {
        this.branchRepository = branchRepository;
        this.referenceGuard = referenceGuard;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
    }

    public PageResponse<BranchResponse> list(
            AuthenticatedUser principal, String q, Pageable pageable) {
        UUID tenantId = auditActor.requireTenantId(principal);
        String pattern = searchPattern(q);
        return transactionCallback.executeInTenant(tenantId, () -> PageResponse.from(
                branchRepository.search(pattern, pageable).map(OrgMapper::toResponse)));
    }

    public BranchResponse get(UUID branchId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId,
                () -> OrgMapper.toResponse(loadActive(branchId)));
    }

    public BranchResponse create(BranchRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String code = OrgValidation.normalizeCode(request.branchCode());

        return transactionCallback.executeInTenant(tenantId, () -> {
            OrgValidation.requireAvailableCode(branchRepository.existsActiveCode(code), "Branch");
            Branch branch = new Branch(
                    tenantId,
                    code,
                    OrgValidation.normalizeName(request.branchName()),
                    OrgValidation.normalizeOptional(request.addressLine1()),
                    OrgValidation.normalizeOptional(request.addressLine2()),
                    OrgValidation.normalizeOptional(request.city()),
                    OrgValidation.normalizeOptional(request.state()),
                    OrgValidation.normalizeOptional(request.pinCode()),
                    OrgValidation.normalizeCountry(request.country()),
                    OrgValidation.normalizeOptional(request.timezone()),
                    actorId);
            branchRepository.saveAndFlush(branch);
            auditService.record("ORG_BRANCH_CREATED", "BRANCH", branch.getBranchId(),
                    Map.of("branchCode", branch.getBranchCode()));
            return OrgMapper.toResponse(branch);
        });
    }

    public BranchResponse update(
            UUID branchId, BranchRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String code = OrgValidation.normalizeCode(request.branchCode());

        return transactionCallback.executeInTenant(tenantId, () -> {
            Branch branch = loadActive(branchId);
            OrgValidation.requireAvailableCode(
                    branchRepository.existsActiveCodeExcluding(code, branchId), "Branch");
            branch.update(
                    code,
                    OrgValidation.normalizeName(request.branchName()),
                    OrgValidation.normalizeOptional(request.addressLine1()),
                    OrgValidation.normalizeOptional(request.addressLine2()),
                    OrgValidation.normalizeOptional(request.city()),
                    OrgValidation.normalizeOptional(request.state()),
                    OrgValidation.normalizeOptional(request.pinCode()),
                    OrgValidation.normalizeCountry(request.country()),
                    OrgValidation.normalizeOptional(request.timezone()),
                    actorId);
            branchRepository.saveAndFlush(branch);
            auditService.record("ORG_BRANCH_UPDATED", "BRANCH", branch.getBranchId(),
                    Map.of("branchCode", branch.getBranchCode()));
            return OrgMapper.toResponse(branch);
        });
    }

    public BranchResponse updateStatus(
            UUID branchId, OrgStatusUpdateRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();

        return transactionCallback.executeInTenant(tenantId, () -> {
            Branch branch = loadActive(branchId);
            branch.changeActive("ACTIVE".equals(request.status()), actorId);
            branchRepository.saveAndFlush(branch);
            auditService.record("ORG_BRANCH_UPDATED", "BRANCH", branch.getBranchId(),
                    Map.of("active", "ACTIVE".equals(request.status())));
            return OrgMapper.toResponse(branch);
        });
    }

    public void delete(UUID branchId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();

        transactionCallback.executeInTenant(tenantId, () -> {
            Branch branch = loadActive(branchId);
            referenceGuard.assertNoActiveEmployeesForBranch(tenantId, branchId);
            branch.softDelete(actorId);
            branchRepository.saveAndFlush(branch);
            auditService.record("ORG_BRANCH_DELETED", "BRANCH", branch.getBranchId(),
                    Map.of("branchCode", branch.getBranchCode()));
            return null;
        });
    }

    private Branch loadActive(UUID branchId) {
        return branchRepository.findActiveById(branchId)
                .orElseThrow(() -> OrgValidation.notFound("Branch"));
    }

    private String searchPattern(String q) {
        String normalized = OrgValidation.normalizeOptional(q);
        return normalized == null ? null : "%" + normalized.toLowerCase() + "%";
    }
}

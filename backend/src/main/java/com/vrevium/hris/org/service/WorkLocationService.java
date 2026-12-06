package com.vrevium.hris.org.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.common.dto.PageResponse;
import com.vrevium.hris.org.dto.OrgStatusUpdateRequest;
import com.vrevium.hris.org.dto.WorkLocationRequest;
import com.vrevium.hris.org.dto.WorkLocationResponse;
import com.vrevium.hris.org.entity.Branch;
import com.vrevium.hris.org.entity.WorkLocation;
import com.vrevium.hris.org.mapper.OrgMapper;
import com.vrevium.hris.org.repository.BranchRepository;
import com.vrevium.hris.org.repository.WorkLocationRepository;
import com.vrevium.hris.org.validation.OrgValidation;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@Service
public class WorkLocationService {

    private final WorkLocationRepository workLocationRepository;
    private final BranchRepository branchRepository;
    private final OrgReferenceGuard referenceGuard;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;

    public WorkLocationService(
            WorkLocationRepository workLocationRepository,
            BranchRepository branchRepository,
            OrgReferenceGuard referenceGuard,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor,
            AuditService auditService) {
        this.workLocationRepository = workLocationRepository;
        this.branchRepository = branchRepository;
        this.referenceGuard = referenceGuard;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
    }

    public PageResponse<WorkLocationResponse> list(
            AuthenticatedUser principal, String q, UUID branchId, Pageable pageable) {
        UUID tenantId = auditActor.requireTenantId(principal);
        String pattern = searchPattern(q);
        return transactionCallback.executeInTenant(tenantId, () -> {
            Map<UUID, String> branchNames = branchNames();
            return PageResponse.from(workLocationRepository.search(pattern, branchId, pageable)
                    .map(location -> OrgMapper.toResponse(
                            location, branchNames.get(location.getBranchId()))));
        });
    }

    public WorkLocationResponse get(UUID workLocationId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            WorkLocation location = loadActive(workLocationId);
            return OrgMapper.toResponse(location, branchName(location.getBranchId()));
        });
    }

    public WorkLocationResponse create(
            WorkLocationRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String code = OrgValidation.normalizeCode(request.workLocationCode());

        return transactionCallback.executeInTenant(tenantId, () -> {
            Branch branch = loadBranch(request.branchId());
            OrgValidation.requireAvailableCode(
                    workLocationRepository.existsActiveCode(code), "Work location");
            WorkLocation location = new WorkLocation(
                    tenantId,
                    request.branchId(),
                    code,
                    OrgValidation.normalizeName(request.workLocationName()),
                    OrgValidation.normalizeOptional(request.addressLine1()),
                    OrgValidation.normalizeOptional(request.addressLine2()),
                    OrgValidation.normalizeOptional(request.city()),
                    OrgValidation.normalizeOptional(request.state()),
                    OrgValidation.normalizeOptional(request.pinCode()),
                    actorId);
            workLocationRepository.saveAndFlush(location);
            auditService.record("ORG_WORK_LOCATION_CREATED", "WORK_LOCATION",
                    location.getWorkLocationId(),
                    Map.of("workLocationCode", location.getWorkLocationCode()));
            return OrgMapper.toResponse(location, branch.getBranchName());
        });
    }

    public WorkLocationResponse update(
            UUID workLocationId, WorkLocationRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String code = OrgValidation.normalizeCode(request.workLocationCode());

        return transactionCallback.executeInTenant(tenantId, () -> {
            WorkLocation location = loadActive(workLocationId);
            Branch branch = loadBranch(request.branchId());
            OrgValidation.requireAvailableCode(
                    workLocationRepository.existsActiveCodeExcluding(code, workLocationId),
                    "Work location");
            location.update(
                    request.branchId(),
                    code,
                    OrgValidation.normalizeName(request.workLocationName()),
                    OrgValidation.normalizeOptional(request.addressLine1()),
                    OrgValidation.normalizeOptional(request.addressLine2()),
                    OrgValidation.normalizeOptional(request.city()),
                    OrgValidation.normalizeOptional(request.state()),
                    OrgValidation.normalizeOptional(request.pinCode()),
                    actorId);
            workLocationRepository.saveAndFlush(location);
            auditService.record("ORG_WORK_LOCATION_UPDATED", "WORK_LOCATION",
                    location.getWorkLocationId(),
                    Map.of("workLocationCode", location.getWorkLocationCode()));
            return OrgMapper.toResponse(location, branch.getBranchName());
        });
    }

    public WorkLocationResponse updateStatus(
            UUID workLocationId, OrgStatusUpdateRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();

        return transactionCallback.executeInTenant(tenantId, () -> {
            WorkLocation location = loadActive(workLocationId);
            location.changeActive("ACTIVE".equals(request.status()), actorId);
            workLocationRepository.saveAndFlush(location);
            auditService.record("ORG_WORK_LOCATION_UPDATED", "WORK_LOCATION",
                    location.getWorkLocationId(),
                    Map.of("active", "ACTIVE".equals(request.status())));
            return OrgMapper.toResponse(location, branchName(location.getBranchId()));
        });
    }

    public void delete(UUID workLocationId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();

        transactionCallback.executeInTenant(tenantId, () -> {
            WorkLocation location = loadActive(workLocationId);
            referenceGuard.assertNoActiveEmployeesForWorkLocation(tenantId, workLocationId);
            location.softDelete(actorId);
            workLocationRepository.saveAndFlush(location);
            auditService.record("ORG_WORK_LOCATION_DELETED", "WORK_LOCATION",
                    location.getWorkLocationId(),
                    Map.of("workLocationCode", location.getWorkLocationCode()));
            return null;
        });
    }

    private WorkLocation loadActive(UUID workLocationId) {
        return workLocationRepository.findActiveById(workLocationId)
                .orElseThrow(() -> OrgValidation.notFound("Work location"));
    }

    private Branch loadBranch(UUID branchId) {
        return branchRepository.findActiveById(branchId)
                .orElseThrow(() -> OrgValidation.validationError(
                        "Branch does not exist in this tenant"));
    }

    private String branchName(UUID branchId) {
        return branchRepository.findActiveById(branchId)
                .map(Branch::getBranchName)
                .orElse(null);
    }

    private Map<UUID, String> branchNames() {
        Map<UUID, String> names = new HashMap<>();
        for (Branch branch : branchRepository.findAllActive()) {
            names.put(branch.getBranchId(), branch.getBranchName());
        }
        return names;
    }

    private String searchPattern(String q) {
        String normalized = OrgValidation.normalizeOptional(q);
        return normalized == null ? null : "%" + normalized.toLowerCase() + "%";
    }
}

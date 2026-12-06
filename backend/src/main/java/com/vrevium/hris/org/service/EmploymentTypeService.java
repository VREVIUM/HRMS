package com.vrevium.hris.org.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.common.dto.PageResponse;
import com.vrevium.hris.org.dto.EmploymentTypeRequest;
import com.vrevium.hris.org.dto.EmploymentTypeResponse;
import com.vrevium.hris.org.dto.OrgStatusUpdateRequest;
import com.vrevium.hris.org.entity.EmploymentType;
import com.vrevium.hris.org.mapper.OrgMapper;
import com.vrevium.hris.org.repository.EmploymentTypeRepository;
import com.vrevium.hris.org.validation.OrgValidation;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.UUID;

@Service
public class EmploymentTypeService {

    private final EmploymentTypeRepository employmentTypeRepository;
    private final OrgReferenceGuard referenceGuard;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;

    public EmploymentTypeService(
            EmploymentTypeRepository employmentTypeRepository,
            OrgReferenceGuard referenceGuard,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor,
            AuditService auditService) {
        this.employmentTypeRepository = employmentTypeRepository;
        this.referenceGuard = referenceGuard;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
    }

    public PageResponse<EmploymentTypeResponse> list(
            AuthenticatedUser principal, String q, Pageable pageable) {
        UUID tenantId = auditActor.requireTenantId(principal);
        String pattern = searchPattern(q);
        return transactionCallback.executeInTenant(tenantId, () -> PageResponse.from(
                employmentTypeRepository.search(pattern, pageable).map(OrgMapper::toResponse)));
    }

    public EmploymentTypeResponse get(UUID employmentTypeId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId,
                () -> OrgMapper.toResponse(loadActive(employmentTypeId)));
    }

    public EmploymentTypeResponse create(
            EmploymentTypeRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String code = OrgValidation.normalizeCode(request.employmentTypeCode());

        return transactionCallback.executeInTenant(tenantId, () -> {
            OrgValidation.requireAvailableCode(
                    employmentTypeRepository.existsActiveCode(code), "Employment type");
            EmploymentType employmentType = new EmploymentType(
                    tenantId,
                    code,
                    OrgValidation.normalizeName(request.employmentTypeName()),
                    OrgValidation.normalizeOptional(request.description()),
                    actorId);
            employmentTypeRepository.saveAndFlush(employmentType);
            auditService.record("ORG_EMPLOYMENT_TYPE_CREATED", "EMPLOYMENT_TYPE",
                    employmentType.getEmploymentTypeId(),
                    Map.of("employmentTypeCode", employmentType.getEmploymentTypeCode()));
            return OrgMapper.toResponse(employmentType);
        });
    }

    public EmploymentTypeResponse update(
            UUID employmentTypeId,
            EmploymentTypeRequest request,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String code = OrgValidation.normalizeCode(request.employmentTypeCode());

        return transactionCallback.executeInTenant(tenantId, () -> {
            EmploymentType employmentType = loadActive(employmentTypeId);
            OrgValidation.requireAvailableCode(
                    employmentTypeRepository.existsActiveCodeExcluding(code, employmentTypeId),
                    "Employment type");
            employmentType.update(
                    code,
                    OrgValidation.normalizeName(request.employmentTypeName()),
                    OrgValidation.normalizeOptional(request.description()),
                    actorId);
            employmentTypeRepository.saveAndFlush(employmentType);
            auditService.record("ORG_EMPLOYMENT_TYPE_UPDATED", "EMPLOYMENT_TYPE",
                    employmentType.getEmploymentTypeId(),
                    Map.of("employmentTypeCode", employmentType.getEmploymentTypeCode()));
            return OrgMapper.toResponse(employmentType);
        });
    }

    public EmploymentTypeResponse updateStatus(
            UUID employmentTypeId,
            OrgStatusUpdateRequest request,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();

        return transactionCallback.executeInTenant(tenantId, () -> {
            EmploymentType employmentType = loadActive(employmentTypeId);
            employmentType.changeActive("ACTIVE".equals(request.status()), actorId);
            employmentTypeRepository.saveAndFlush(employmentType);
            auditService.record("ORG_EMPLOYMENT_TYPE_UPDATED", "EMPLOYMENT_TYPE",
                    employmentType.getEmploymentTypeId(),
                    Map.of("active", "ACTIVE".equals(request.status())));
            return OrgMapper.toResponse(employmentType);
        });
    }

    public void delete(UUID employmentTypeId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();

        transactionCallback.executeInTenant(tenantId, () -> {
            EmploymentType employmentType = loadActive(employmentTypeId);
            referenceGuard.assertNoActiveEmployeesForEmploymentType(tenantId, employmentTypeId);
            employmentType.softDelete(actorId);
            employmentTypeRepository.saveAndFlush(employmentType);
            auditService.record("ORG_EMPLOYMENT_TYPE_DELETED", "EMPLOYMENT_TYPE",
                    employmentType.getEmploymentTypeId(),
                    Map.of("employmentTypeCode", employmentType.getEmploymentTypeCode()));
            return null;
        });
    }

    private EmploymentType loadActive(UUID employmentTypeId) {
        return employmentTypeRepository.findActiveById(employmentTypeId)
                .orElseThrow(() -> OrgValidation.notFound("Employment type"));
    }

    private String searchPattern(String q) {
        String normalized = OrgValidation.normalizeOptional(q);
        return normalized == null ? null : "%" + normalized.toLowerCase() + "%";
    }
}

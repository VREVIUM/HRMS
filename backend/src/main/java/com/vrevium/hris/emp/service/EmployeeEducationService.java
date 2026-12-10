package com.vrevium.hris.emp.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.emp.dto.EmpProfileDtos.EducationRequest;
import com.vrevium.hris.emp.dto.EmpProfileDtos.EducationResponse;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.entity.EmployeeEducation;
import com.vrevium.hris.emp.repository.EmployeeEducationRepository;
import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.org.validation.OrgValidation;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class EmployeeEducationService {

    private final EmployeeEducationRepository educationRepository;
    private final EmployeeRepository employeeRepository;
    private final EmployeeAccessGuard accessGuard;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;

    public EmployeeEducationService(EmployeeEducationRepository educationRepository,
                                    EmployeeRepository employeeRepository,
                                    EmployeeAccessGuard accessGuard,
                                    TenantAwareTransactionCallback transactionCallback,
                                    AuditActor auditActor,
                                    AuditService auditService) {
        this.educationRepository = educationRepository;
        this.employeeRepository = employeeRepository;
        this.accessGuard = accessGuard;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
    }

    public List<EducationResponse> list(UUID employeeId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            loadReadable(employeeId, principal);
            return educationRepository.findActiveByEmployee(employeeId).stream()
                    .map(this::toResponse).toList();
        });
    }

    public EducationResponse create(UUID employeeId, EducationRequest request,
                                    AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        validateDates(request);
        String degree = requireText(request.degree(), "Degree");
        return transactionCallback.executeInTenant(tenantId, () -> {
            loadReadable(employeeId, principal);
            if (request.highest()) {
                educationRepository.clearHighest(employeeId);
            }
            EmployeeEducation education = new EmployeeEducation(
                    tenantId, employeeId, degree, optional(request.institution()),
                    optional(request.fieldOfStudy()), request.startDate(), request.endDate(),
                    optional(request.gradeOrCgpa()), request.highest(), actorId);
            educationRepository.saveAndFlush(education);
            auditService.record("EMPLOYEE_EDUCATION_CREATED", "EMPLOYEE_EDUCATION",
                    education.getEducationId(),
                    Map.of("employeeId", employeeId.toString(),
                            "highest", request.highest()));
            return toResponse(education);
        });
    }

    public EducationResponse update(UUID employeeId, UUID educationId,
                                    EducationRequest request,
                                    AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        validateDates(request);
        String degree = requireText(request.degree(), "Degree");
        return transactionCallback.executeInTenant(tenantId, () -> {
            loadReadable(employeeId, principal);
            EmployeeEducation education = educationRepository
                    .findActiveById(educationId, employeeId)
                    .orElseThrow(() -> OrgValidation.notFound("Education record"));
            if (request.highest() && !education.isHighest()) {
                educationRepository.clearHighest(employeeId);
                education = educationRepository
                        .findActiveById(educationId, employeeId)
                        .orElseThrow(() -> OrgValidation.notFound("Education record"));
            }
            education.update(degree, optional(request.institution()),
                    optional(request.fieldOfStudy()), request.startDate(), request.endDate(),
                    optional(request.gradeOrCgpa()), request.highest(), actorId);
            educationRepository.saveAndFlush(education);
            auditService.record("EMPLOYEE_EDUCATION_UPDATED", "EMPLOYEE_EDUCATION",
                    education.getEducationId(),
                    Map.of("employeeId", employeeId.toString()));
            return toResponse(education);
        });
    }

    public void delete(UUID employeeId, UUID educationId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        transactionCallback.executeInTenant(tenantId, () -> {
            loadReadable(employeeId, principal);
            EmployeeEducation education = educationRepository
                    .findActiveById(educationId, employeeId)
                    .orElseThrow(() -> OrgValidation.notFound("Education record"));
            education.softDelete(actorId);
            educationRepository.saveAndFlush(education);
            auditService.record("EMPLOYEE_EDUCATION_DELETED", "EMPLOYEE_EDUCATION",
                    education.getEducationId(),
                    Map.of("employeeId", employeeId.toString()));
            return null;
        });
    }

    private Employee loadReadable(UUID employeeId, AuthenticatedUser principal) {
        Employee employee = employeeRepository.findActiveById(employeeId)
                .orElseThrow(() -> OrgValidation.notFound("Employee"));
        accessGuard.requireReadable(employee, principal);
        return employee;
    }

    private void validateDates(EducationRequest request) {
        if (request.startDate() != null && request.endDate() != null
                && request.endDate().isBefore(request.startDate())) {
            throw OrgValidation.validationError(
                    "Education end date cannot be before the start date");
        }
    }

    private EducationResponse toResponse(EmployeeEducation education) {
        return new EducationResponse(
                education.getEducationId(),
                education.getEmployeeId(),
                education.getDegree(),
                education.getInstitution(),
                education.getFieldOfStudy(),
                education.getStartDate(),
                education.getEndDate(),
                education.getGradeOrCgpa(),
                education.isHighest(),
                education.getCreatedAt(),
                education.getUpdatedAt());
    }

    private String requireText(String value, String label) {
        String normalized = optional(value);
        if (normalized == null) {
            throw OrgValidation.validationError(label + " is required");
        }
        return normalized;
    }

    private String optional(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

}

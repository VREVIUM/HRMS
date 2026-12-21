package com.vrevium.hris.emp.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.emp.dto.EmpProfileDtos.LifecycleEventRequest;
import com.vrevium.hris.emp.dto.EmpProfileDtos.LifecycleEventResponse;
import com.vrevium.hris.emp.dto.EmpProfileDtos.ProbationReviewRequest;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.entity.EmployeeLifecycleEvent;
import com.vrevium.hris.emp.repository.EmployeeLifecycleEventRepository;
import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.notif.service.WorkflowNotifier;
import org.springframework.beans.factory.annotation.Autowired;
import com.vrevium.hris.org.entity.EmploymentType;
import com.vrevium.hris.org.repository.EmploymentTypeRepository;
import com.vrevium.hris.org.validation.OrgValidation;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class EmployeeLifecycleService {

    private static final Set<String> EVENT_TYPES = Set.of(
            "PROBATION_START", "PROBATION_END", "CONFIRMATION", "TRANSFER", "PROMOTION",
            "DEMOTION", "SEPARATION", "REHIRE", "CONTRACT_RENEWAL");

    private final EmployeeLifecycleEventRepository lifecycleRepository;
    private final EmployeeRepository employeeRepository;
    private final EmploymentTypeRepository employmentTypeRepository;
    private final EmployeeAccessGuard accessGuard;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;

    @Autowired
    private WorkflowNotifier workflowNotifier;

    public EmployeeLifecycleService(EmployeeLifecycleEventRepository lifecycleRepository,
                                    EmployeeRepository employeeRepository,
                                    EmploymentTypeRepository employmentTypeRepository,
                                    EmployeeAccessGuard accessGuard,
                                    TenantAwareTransactionCallback transactionCallback,
                                    AuditActor auditActor,
                                    AuditService auditService) {
        this.lifecycleRepository = lifecycleRepository;
        this.employeeRepository = employeeRepository;
        this.employmentTypeRepository = employmentTypeRepository;
        this.accessGuard = accessGuard;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
    }

    public List<LifecycleEventResponse> list(UUID employeeId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            loadReadable(employeeId, principal);
            return lifecycleRepository.findForEmployee(employeeId).stream()
                    .map(this::toResponse).toList();
        });
    }

    public LifecycleEventResponse record(UUID employeeId, LifecycleEventRequest request,
                                         AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String eventType = normalizeType(request.eventType());
        return transactionCallback.executeInTenant(tenantId, () -> {
            Employee employee = loadReadable(employeeId, principal);
            if (lifecycleRepository.existsForEmployeeOn(
                    employeeId, eventType, request.effectiveDate())) {
                throw new BusinessException(HttpStatus.CONFLICT,
                        "LIFECYCLE_EVENT_ALREADY_RECORDED",
                        "This lifecycle event is already recorded for that date");
            }
            EmployeeLifecycleEvent event = new EmployeeLifecycleEvent(tenantId, employeeId,
                    eventType, request.effectiveDate(), request.oldValues(),
                    request.newValues(), auditActor.requireActorId(), request.approvedBy(),
                    request.workflowInstanceId(),
                    request.remarks() == null ? null : request.remarks().trim());
            lifecycleRepository.saveAndFlush(event);
            auditService.record("EMPLOYEE_LIFECYCLE_EVENT_RECORDED",
                    "EMPLOYEE_LIFECYCLE_EVENT", event.getLifecycleEventId(),
                    Map.of("employeeId", employeeId.toString(), "eventType", eventType));
            workflowNotifier.notifyEmployeeManagerHr(tenantId, employeeId,
                    "EMPLOYEE_LIFECYCLE_RECORDED", "EMPLOYEE_LIFECYCLE_EVENT",
                    event.getLifecycleEventId(), "/employees",
                    Map.of(
                            "employeeName", fullName(employee),
                            "eventType", eventType,
                            "eventDate", request.effectiveDate().toString()));
            return toResponse(event);
        });
    }

    public LifecycleEventResponse probationReview(UUID employeeId,
                                                  ProbationReviewRequest request,
                                                  AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        return transactionCallback.executeInTenant(tenantId, () -> {
            Employee employee = loadReadable(employeeId, principal);
            LocalDate effectiveDate = request.effectiveDate() == null
                    ? LocalDate.now() : request.effectiveDate();
            Map<String, Object> newValues = new LinkedHashMap<>();
            newValues.put("event", "CONFIRMATION");
            newValues.put("employmentStatus", employee.getEmploymentStatus());
            newValues.put("dateOfJoining", employee.getDateOfJoining().toString());
            probationEndDate(employee).ifPresent(end ->
                    newValues.put("probationEndDate", end.toString()));
            EmployeeLifecycleEvent event = new EmployeeLifecycleEvent(tenantId, employeeId,
                    EmployeeLifecycleEvent.CONFIRMATION, effectiveDate, null, newValues,
                    actorId, null, null,
                    request.remarks() == null ? null : request.remarks().trim());
            lifecycleRepository.saveAndFlush(event);
            auditService.record("EMPLOYEE_PROBATION_REVIEWED",
                    "EMPLOYEE_LIFECYCLE_EVENT", event.getLifecycleEventId(),
                    Map.of("employeeId", employeeId.toString(),
                            "effectiveDate", effectiveDate.toString()));
            return toResponse(event);
        });
    }

    private java.util.Optional<LocalDate> probationEndDate(Employee employee) {
        if (employee.getEmploymentTypeId() == null) {
            return java.util.Optional.empty();
        }
        EmploymentType type = employmentTypeRepository
                .findActiveById(employee.getEmploymentTypeId()).orElse(null);
        if (type == null || type.getProbationPeriodMonths() <= 0) {
            return java.util.Optional.empty();
        }
        return java.util.Optional.of(
                employee.getDateOfJoining().plusMonths(type.getProbationPeriodMonths()));
    }

    private String fullName(Employee employee) {
        StringBuilder name = new StringBuilder(employee.getFirstName());
        if (employee.getLastName() != null && !employee.getLastName().isBlank()) {
            name.append(' ').append(employee.getLastName());
        }
        return name.toString().trim();
    }

    private Employee loadReadable(UUID employeeId, AuthenticatedUser principal) {
        Employee employee = employeeRepository.findActiveById(employeeId)
                .orElseThrow(() -> OrgValidation.notFound("Employee"));
        accessGuard.requireReadable(employee, principal);
        return employee;
    }

    private LifecycleEventResponse toResponse(EmployeeLifecycleEvent event) {
        return new LifecycleEventResponse(
                event.getLifecycleEventId(),
                event.getEmployeeId(),
                event.getEventType(),
                event.getEffectiveDate(),
                event.getOldValues(),
                event.getNewValues(),
                event.getInitiatedBy(),
                event.getApprovedBy(),
                event.getApprovedAt(),
                event.getWorkflowInstanceId(),
                event.getRemarks(),
                event.getCreatedAt());
    }

    private String normalizeType(String value) {
        String eventType = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        if (!EVENT_TYPES.contains(eventType)) {
            throw OrgValidation.validationError("Unknown lifecycle event type");
        }
        return eventType;
    }
}

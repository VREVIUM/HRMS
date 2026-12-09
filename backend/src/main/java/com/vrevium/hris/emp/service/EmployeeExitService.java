package com.vrevium.hris.emp.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.emp.dto.EmpProfileDtos.ClearanceItemRequest;
import com.vrevium.hris.emp.dto.EmpProfileDtos.ClearanceItemResponse;
import com.vrevium.hris.emp.dto.EmpProfileDtos.ExitRequest;
import com.vrevium.hris.emp.dto.EmpProfileDtos.ExitResponse;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.entity.EmployeeExitClearanceItem;
import com.vrevium.hris.emp.entity.EmployeeExitProcess;
import com.vrevium.hris.emp.entity.EmployeeLifecycleEvent;
import com.vrevium.hris.emp.repository.EmployeeExitClearanceItemRepository;
import com.vrevium.hris.emp.repository.EmployeeExitProcessRepository;
import com.vrevium.hris.emp.repository.EmployeeLifecycleEventRepository;
import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.org.service.OrgChartRefresher;
import com.vrevium.hris.org.validation.OrgValidation;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class EmployeeExitService {

    private static final Set<String> EXIT_TYPES =
            Set.of("RESIGNATION", "TERMINATION", "RETIREMENT", "DEATH", "ABSCONDING");
    private static final List<DefaultClearanceItem> DEFAULT_CLEARANCE = List.of(
            new DefaultClearanceItem("IT", "Return laptop and IT assets"),
            new DefaultClearanceItem("IT", "Disable email and system access"),
            new DefaultClearanceItem("ASSET", "Return ID card and access badge"),
            new DefaultClearanceItem("FINANCE", "Clear advances and expense claims"),
            new DefaultClearanceItem("HR", "Complete exit interview and handover"),
            new DefaultClearanceItem("ACCESS", "Revoke building and visitor access"));

    private final EmployeeExitProcessRepository exitRepository;
    private final EmployeeExitClearanceItemRepository clearanceRepository;
    private final EmployeeLifecycleEventRepository lifecycleRepository;
    private final EmployeeRepository employeeRepository;
    private final EmployeeAccessGuard accessGuard;
    private final OrgChartRefresher orgChartRefresher;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;

    public EmployeeExitService(EmployeeExitProcessRepository exitRepository,
                               EmployeeExitClearanceItemRepository clearanceRepository,
                               EmployeeLifecycleEventRepository lifecycleRepository,
                               EmployeeRepository employeeRepository,
                               EmployeeAccessGuard accessGuard,
                               OrgChartRefresher orgChartRefresher,
                               TenantAwareTransactionCallback transactionCallback,
                               AuditActor auditActor,
                               AuditService auditService) {
        this.exitRepository = exitRepository;
        this.clearanceRepository = clearanceRepository;
        this.lifecycleRepository = lifecycleRepository;
        this.employeeRepository = employeeRepository;
        this.accessGuard = accessGuard;
        this.orgChartRefresher = orgChartRefresher;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
    }

    public ExitResponse get(UUID employeeId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            loadReadable(employeeId, principal);
            EmployeeExitProcess process = exitRepository.findOpenByEmployee(employeeId)
                    .orElseThrow(() -> OrgValidation.notFound("Exit process"));
            return toResponse(process);
        });
    }

    public ExitResponse initiate(UUID employeeId, ExitRequest request,
                                 AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String exitType = normalizeExitType(request.exitType());
        if (request.lastWorkingDay().isBefore(request.resignationDate())) {
            throw OrgValidation.validationError(
                    "Last working day cannot be before the resignation date");
        }
        return transactionCallback.executeInTenant(tenantId, () -> {
            Employee employee = loadReadable(employeeId, principal);
            exitRepository.findOpenByEmployee(employeeId).ifPresent(existing -> {
                throw new BusinessException(HttpStatus.CONFLICT,
                        "EXIT_ALREADY_INITIATED",
                        "An exit process is already open for this employee");
            });
            if (Employee.STATUS_TERMINATED.equals(employee.getEmploymentStatus())) {
                throw OrgValidation.validationError(
                        "A terminated employee cannot start a new exit process");
            }
            EmployeeExitProcess process = new EmployeeExitProcess(tenantId, employeeId,
                    request.resignationDate(), request.lastWorkingDay(), exitType,
                    request.noticePeriodDays(), trimToNull(request.exitInterviewNotes()),
                    actorId);
            exitRepository.saveAndFlush(process);

            List<String> items = request.clearanceItems() == null
                    || request.clearanceItems().isEmpty()
                    ? DEFAULT_CLEARANCE.stream().map(DefaultClearanceItem::itemName).toList()
                    : request.clearanceItems();
            if (request.clearanceItems() == null || request.clearanceItems().isEmpty()) {
                for (DefaultClearanceItem item : DEFAULT_CLEARANCE) {
                    clearanceRepository.save(new EmployeeExitClearanceItem(
                            tenantId, process.getExitProcessId(), item.category(),
                            item.itemName(), actorId));
                }
            } else {
                for (String item : items) {
                    clearanceRepository.save(new EmployeeExitClearanceItem(
                            tenantId, process.getExitProcessId(), "HR",
                            item.trim(), actorId));
                }
            }
            clearanceRepository.flush();

            if (Employee.STATUS_ACTIVE.equals(employee.getEmploymentStatus())) {
                employee.changeEmploymentStatus(Employee.STATUS_ON_NOTICE, actorId);
                employeeRepository.saveAndFlush(employee);
                orgChartRefresher.refresh();
            }

            lifecycleRepository.saveAndFlush(new EmployeeLifecycleEvent(tenantId, employeeId,
                    "SEPARATION", request.lastWorkingDay(), null,
                    Map.of("exitType", exitType,
                            "lastWorkingDay", request.lastWorkingDay().toString()),
                    actorId, null, null, "Exit process initiated"));
            auditService.record("EMPLOYEE_EXIT_INITIATED", "EMPLOYEE_EXIT",
                    process.getExitProcessId(),
                    Map.of("employeeId", employeeId.toString(), "exitType", exitType));
            return toResponse(process);
        });
    }

    public List<ClearanceItemResponse> clearance(UUID employeeId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            loadReadable(employeeId, principal);
            EmployeeExitProcess process = exitRepository.findOpenByEmployee(employeeId)
                    .orElseThrow(() -> OrgValidation.notFound("Exit process"));
            return clearanceRepository.findForProcess(process.getExitProcessId()).stream()
                    .map(this::toResponse).toList();
        });
    }

    public ClearanceItemResponse updateClearanceItem(UUID employeeId, UUID clearanceItemId,
                                                     ClearanceItemRequest request,
                                                     AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String status = request.status() == null
                ? "" : request.status().trim().toUpperCase(Locale.ROOT);
        if (!EmployeeExitClearanceItem.CLEARED.equals(status)
                && !EmployeeExitClearanceItem.WAIVED.equals(status)
                && !EmployeeExitClearanceItem.PENDING.equals(status)) {
            throw OrgValidation.validationError(
                    "Clearance status must be PENDING, CLEARED or WAIVED");
        }
        return transactionCallback.executeInTenant(tenantId, () -> {
            Employee employee = loadReadable(employeeId, principal);
            EmployeeExitProcess process = exitRepository.findOpenByEmployee(employeeId)
                    .orElseThrow(() -> OrgValidation.notFound("Exit process"));
            EmployeeExitClearanceItem item = clearanceRepository
                    .findActiveById(clearanceItemId)
                    .filter(found -> found.getExitProcessId()
                            .equals(process.getExitProcessId()))
                    .orElseThrow(() -> OrgValidation.notFound("Clearance item"));
            if (EmployeeExitClearanceItem.PENDING.equals(status)) {
                item.reopen(actorId);
            } else {
                item.clear(status, trimToNull(request.remarks()), actorId);
            }
            clearanceRepository.saveAndFlush(item);
            recalculateClearanceStatus(process, actorId);
            auditService.record("EMPLOYEE_EXIT_CLEARANCE_UPDATED", "EMPLOYEE_EXIT_CLEARANCE",
                    item.getClearanceItemId(),
                    Map.of("employeeId", employee.getEmployeeId().toString(),
                            "status", status));
            return toResponse(item);
        });
    }

    private void recalculateClearanceStatus(EmployeeExitProcess process, UUID actorId) {
        long pending = clearanceRepository.countPending(process.getExitProcessId());
        String status = pending == 0
                ? EmployeeExitProcess.CLEARANCE_COMPLETE
                : EmployeeExitProcess.CLEARANCE_IN_PROGRESS;
        if (!status.equals(process.getClearanceStatus())) {
            process.changeClearanceStatus(status, actorId);
            exitRepository.saveAndFlush(process);
        }
    }

    private Employee loadReadable(UUID employeeId, AuthenticatedUser principal) {
        Employee employee = employeeRepository.findActiveById(employeeId)
                .orElseThrow(() -> OrgValidation.notFound("Employee"));
        accessGuard.requireReadable(employee, principal);
        return employee;
    }

    private ExitResponse toResponse(EmployeeExitProcess process) {
        List<EmployeeExitClearanceItem> items =
                clearanceRepository.findForProcess(process.getExitProcessId());
        long pending = items.stream()
                .filter(item -> EmployeeExitClearanceItem.PENDING.equals(item.getStatus()))
                .count();
        return new ExitResponse(
                process.getExitProcessId(),
                process.getEmployeeId(),
                process.getResignationDate(),
                process.getLastWorkingDay(),
                process.getExitType(),
                process.getNoticePeriodDays(),
                process.getClearanceStatus(),
                process.getFinalSettlementStatus(),
                process.getExitInterviewNotes(),
                pending,
                items.stream().map(this::toResponse).toList(),
                process.getCreatedAt(),
                process.getUpdatedAt());
    }

    private ClearanceItemResponse toResponse(EmployeeExitClearanceItem item) {
        return new ClearanceItemResponse(
                item.getClearanceItemId(),
                item.getCategory(),
                item.getItemName(),
                item.getStatus(),
                item.getClearedBy(),
                item.getClearedAt(),
                item.getRemarks());
    }

    private String normalizeExitType(String value) {
        String type = value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
        if (!EXIT_TYPES.contains(type)) {
            throw OrgValidation.validationError("Unknown exit type");
        }
        return type;
    }

    private String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private record DefaultClearanceItem(String category, String itemName) {
    }
}

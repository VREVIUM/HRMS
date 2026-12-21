package com.vrevium.hris.shift.service;

import com.vrevium.hris.att.entity.AttendancePolicy;
import com.vrevium.hris.att.repository.AttendancePolicyRepository;
import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.notif.service.WorkflowNotifier;
import org.springframework.beans.factory.annotation.Autowired;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.shift.dto.ShiftSwapCreateRequest;
import com.vrevium.hris.shift.dto.ShiftSwapResponse;
import com.vrevium.hris.shift.dto.ShiftSwapReviewRequest;
import com.vrevium.hris.shift.entity.ShiftAssignment;
import com.vrevium.hris.shift.entity.ShiftSwapRequest;
import com.vrevium.hris.shift.repository.ShiftAssignmentRepository;
import com.vrevium.hris.shift.repository.ShiftSwapRequestRepository;
import com.vrevium.hris.shift.validation.ShiftValidation;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class ShiftSwapService {

    private static final String SWAP_CREATE = "SHIFT_SWAP_CREATE";
    private static final String SWAP_REVIEW = "SHIFT_SWAP_REVIEW";

    private final ShiftSwapRequestRepository swapRepository;
    private final ShiftAssignmentRepository assignmentRepository;
    private final AttendancePolicyRepository attendancePolicyRepository;
    private final EmployeeRepository employeeRepository;
    private final ShiftAccessGuard accessGuard;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;

    @Autowired
    private WorkflowNotifier workflowNotifier;

    public ShiftSwapService(
            ShiftSwapRequestRepository swapRepository,
            ShiftAssignmentRepository assignmentRepository,
            AttendancePolicyRepository attendancePolicyRepository,
            EmployeeRepository employeeRepository,
            ShiftAccessGuard accessGuard,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor,
            AuditService auditService) {
        this.swapRepository = swapRepository;
        this.assignmentRepository = assignmentRepository;
        this.attendancePolicyRepository = attendancePolicyRepository;
        this.employeeRepository = employeeRepository;
        this.accessGuard = accessGuard;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
    }

    public List<ShiftSwapResponse> list(
            String status, UUID employeeId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        String normalized = normalizeStatus(status);
        return transactionCallback.executeInTenant(tenantId, () -> {
            UUID scope = employeeId;
            if (!accessGuard.hasAuthority(SWAP_REVIEW)) {
                Employee self = accessGuard.requireSelf(principal);
                scope = self.getEmployeeId();
            }
            List<ShiftSwapRequest> requests =
                    swapRepository.search(normalized, scope);
            Map<UUID, Employee> employees = employees(requests);
            return requests.stream()
                    .map(request -> toResponse(
                            request,
                            employees.get(request.getRequesterId()),
                            employees.get(request.getTargetEmployeeId())))
                    .toList();
        });
    }

    public ShiftSwapResponse create(
            ShiftSwapCreateRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        return transactionCallback.executeInTenant(tenantId, () -> {
            Employee requester = accessGuard.requireSelf(principal);
            Employee target = employeeRepository.findActiveById(request.targetEmployeeId())
                    .orElseThrow(() -> ShiftValidation.notFound("Target employee"));
            if (requester.getEmployeeId().equals(target.getEmployeeId())) {
                throw ShiftValidation.validationError(
                        "You cannot request a swap with yourself");
            }
            LocalDate today = LocalDate.now();
            AttendancePolicy policy = attendancePolicyRepository
                    .findActiveByTenantId(tenantId)
                    .orElse(null);
            int noticeHours = policy == null
                    ? AttendancePolicy.DEFAULT_SWAP_MIN_NOTICE_HOURS
                    : policy.getSwapMinNoticeHours();
            if (request.swapDate().isBefore(today)
                    || ChronoUnit.HOURS.between(
                            today.atStartOfDay(),
                            request.swapDate().atStartOfDay()) < noticeHours) {
                throw ShiftValidation.validationError(
                        "Swap requests need at least " + noticeHours
                                + " hours of notice");
            }
            int maxPerMonth = policy == null
                    ? AttendancePolicy.DEFAULT_SWAP_MAX_PER_MONTH
                    : policy.getSwapMaxPerMonth();
            LocalDate monthStart = request.swapDate().withDayOfMonth(1);
            LocalDate monthEnd = monthStart.plusMonths(1).minusDays(1);
            long used = swapRepository.countForRequesterBetween(
                    requester.getEmployeeId(), monthStart, monthEnd);
            if (used >= maxPerMonth) {
                throw new BusinessException(
                        HttpStatus.CONFLICT,
                        "SHIFT_SWAP_LIMIT_REACHED",
                        "You have reached the monthly swap limit of " + maxPerMonth);
            }
            ShiftAssignment requesterAssignment = assignmentRepository
                    .findCurrent(requester.getEmployeeId(), request.swapDate())
                    .orElseThrow(() -> ShiftValidation.validationError(
                            "You need a fixed shift assignment on the swap date"));
            ShiftAssignment targetAssignment = assignmentRepository
                    .findCurrent(target.getEmployeeId(), request.swapDate())
                    .orElseThrow(() -> ShiftValidation.validationError(
                            "The selected colleague has no fixed shift assignment on that date"));
            ShiftSwapRequest entity = new ShiftSwapRequest(
                    tenantId,
                    requester.getEmployeeId(),
                    target.getEmployeeId(),
                    requesterAssignment.getShiftAssignmentId(),
                    targetAssignment.getShiftAssignmentId(),
                    request.swapDate(),
                    request.reason().trim(),
                    actorId);
            ShiftSwapRequest saved = swapRepository.saveAndFlush(entity);
            auditService.record("SHIFT_SWAP_REQUESTED", "SHIFT_SWAP_REQUEST",
                    saved.getSwapRequestId(),
                    Map.of(
                            "requesterId", requester.getEmployeeId(),
                            "targetEmployeeId", target.getEmployeeId(),
                            "swapDate", saved.getSwapDate()));
            // WF-SHIFT-007: both employees and the reviewers are notified.
            java.util.Set<UUID> swapRecipients = new java.util.LinkedHashSet<>();
            swapRecipients.addAll(workflowNotifier.employeeUserIds(tenantId,
                    requester.getEmployeeId()));
            swapRecipients.addAll(workflowNotifier.employeeUserIds(tenantId,
                    target.getEmployeeId()));
            swapRecipients.addAll(workflowNotifier.managerUserIds(tenantId,
                    requester.getEmployeeId()));
            swapRecipients.addAll(workflowNotifier.managerUserIds(tenantId,
                    target.getEmployeeId()));
            swapRecipients.addAll(workflowNotifier.hrUserIds(tenantId));
            workflowNotifier.notifyUsersInTenant(tenantId, swapRecipients,
                    "SHIFT_SWAP_REQUESTED", "SHIFT_SWAP_REQUEST", saved.getSwapRequestId(),
                    "/shifts/swap", Map.of(
                            "employeeName", employeeName(requester),
                            "swapDate", saved.getSwapDate().toString()));
            return toResponse(saved, requester, target);
        });
    }

    public ShiftSwapResponse approve(
            UUID swapRequestId,
            ShiftSwapReviewRequest request,
            AuthenticatedUser principal) {
        return review(swapRequestId, request, principal, true);
    }

    public ShiftSwapResponse reject(
            UUID swapRequestId,
            ShiftSwapReviewRequest request,
            AuthenticatedUser principal) {
        return review(swapRequestId, request, principal, false);
    }

    public ShiftSwapResponse cancel(
            UUID swapRequestId,
            ShiftSwapReviewRequest request,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        return transactionCallback.executeInTenant(tenantId, () -> {
            ShiftSwapRequest entity = requirePending(swapRequestId);
            Employee self = accessGuard.requireSelf(principal);
            if (!self.getEmployeeId().equals(entity.getRequesterId())) {
                throw new BusinessException(
                        HttpStatus.FORBIDDEN,
                        "FORBIDDEN",
                        "Only the requester can cancel this swap request");
            }
            entity.cancel(actorId, request == null ? null : request.remarks());
            ShiftSwapRequest saved = swapRepository.saveAndFlush(entity);
            auditService.record("SHIFT_SWAP_CANCELLED", "SHIFT_SWAP_REQUEST",
                    saved.getSwapRequestId(), Map.of());
            return toResponse(
                    saved,
                    employeeRepository.findActiveById(saved.getRequesterId()).orElse(null),
                    employeeRepository.findActiveById(saved.getTargetEmployeeId()).orElse(null));
        });
    }

    private ShiftSwapResponse review(
            UUID swapRequestId,
            ShiftSwapReviewRequest request,
            AuthenticatedUser principal,
            boolean approve) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String remarks = request == null || request.remarks() == null
                ? null : request.remarks().trim();
        return transactionCallback.executeInTenant(tenantId, () -> {
            ShiftSwapRequest entity = requirePending(swapRequestId);
            requireReviewer(entity, principal);
            if (approve) {
                entity.approve(actorId, remarks, actorId);
            } else {
                entity.reject(actorId, remarks, actorId);
            }
            ShiftSwapRequest saved = swapRepository.saveAndFlush(entity);
            auditService.record(
                    approve ? "SHIFT_SWAP_APPROVED" : "SHIFT_SWAP_REJECTED",
                    "SHIFT_SWAP_REQUEST",
                    saved.getSwapRequestId(),
                    Map.of("swapDate", saved.getSwapDate()));
            Employee requester = employeeRepository.findActiveById(saved.getRequesterId()).orElse(null);
            Employee target = employeeRepository.findActiveById(saved.getTargetEmployeeId()).orElse(null);
            java.util.Set<UUID> swapRecipients = new java.util.LinkedHashSet<>();
            swapRecipients.addAll(workflowNotifier.employeeUserIds(tenantId, saved.getRequesterId()));
            swapRecipients.addAll(workflowNotifier.employeeUserIds(tenantId, saved.getTargetEmployeeId()));
            swapRecipients.addAll(workflowNotifier.hrUserIds(tenantId));
            workflowNotifier.notifyUsersInTenant(tenantId, swapRecipients,
                    approve ? "SHIFT_SWAP_APPROVED" : "SHIFT_SWAP_REJECTED",
                    "SHIFT_SWAP_REQUEST", saved.getSwapRequestId(), "/shifts/swap",
                    Map.of(
                            "swapDate", saved.getSwapDate().toString(),
                            "reason", remarks == null ? "" : remarks));
            return toResponse(saved, requester, target);
        });
    }

    /**
     * HR administrators and tenant administrators review every swap. Managers
     * review only swaps involving one of their direct reports.
     */
    private void requireReviewer(ShiftSwapRequest request, AuthenticatedUser principal) {
        // WF-SHIFT-002: the requester can never review their own swap, even
        // when they manage the target employee or hold an HR role.
        employeeRepository.findActiveByTenantUserId(principal.userId())
                .filter(own -> own.getEmployeeId().equals(request.getRequesterId()))
                .ifPresent(own -> {
                    throw new BusinessException(
                            HttpStatus.FORBIDDEN,
                            "SHIFT_SWAP_SELF_REVIEW_FORBIDDEN",
                            "You cannot review your own shift swap request");
                });
        if (principal.roles() != null
                && (principal.roles().contains("HR_ADMIN")
                    || principal.roles().contains("TENANT_ADMIN"))) {
            return;
        }
        Employee self = accessGuard.requireSelf(principal);
        if (self.getEmployeeId().equals(request.getRequesterId())) {
            throw new BusinessException(
                    HttpStatus.FORBIDDEN,
                    "SHIFT_SWAP_SELF_REVIEW_FORBIDDEN",
                    "You cannot review your own shift swap request");
        }
        Employee requester = employeeRepository.findActiveById(request.getRequesterId())
                .orElse(null);
        Employee target = employeeRepository.findActiveById(request.getTargetEmployeeId())
                .orElse(null);
        boolean managesRequester = requester != null
                && self.getEmployeeId().equals(requester.getReportingManagerId());
        boolean managesTarget = target != null
                && self.getEmployeeId().equals(target.getReportingManagerId());
        if (!managesRequester && !managesTarget) {
            throw new BusinessException(
                    HttpStatus.FORBIDDEN,
                    "FORBIDDEN",
                    "You can only review swaps for your direct reports");
        }
    }

    private ShiftSwapRequest requirePending(UUID swapRequestId) {
        ShiftSwapRequest entity = swapRepository.findActiveByIdForUpdate(swapRequestId)
                .orElseThrow(() -> ShiftValidation.notFound("Shift swap request"));
        if (!ShiftSwapRequest.STATUS_PENDING.equals(entity.getRequestStatus())) {
            throw new BusinessException(
                    HttpStatus.CONFLICT,
                    "SHIFT_SWAP_NOT_PENDING",
                    "Only pending swap requests can be reviewed");
        }
        return entity;
    }

    private String normalizeStatus(String status) {
        if (status == null || status.isBlank()) {
            return null;
        }
        String normalized = status.trim().toUpperCase();
        if (!Set.of(
                ShiftSwapRequest.STATUS_PENDING,
                ShiftSwapRequest.STATUS_APPROVED,
                ShiftSwapRequest.STATUS_REJECTED,
                ShiftSwapRequest.STATUS_CANCELLED).contains(normalized)) {
            throw ShiftValidation.validationError("Unknown swap status");
        }
        return normalized;
    }

    private Map<UUID, Employee> employees(List<ShiftSwapRequest> requests) {
        Set<UUID> ids = new HashSet<>();
        for (ShiftSwapRequest request : requests) {
            ids.add(request.getRequesterId());
            ids.add(request.getTargetEmployeeId());
        }
        Map<UUID, Employee> employees = new HashMap<>();
        if (!ids.isEmpty()) {
            for (Employee employee : employeeRepository.findActiveByIds(ids)) {
                employees.put(employee.getEmployeeId(), employee);
            }
        }
        return employees;
    }

    private ShiftSwapResponse toResponse(
            ShiftSwapRequest request, Employee requester, Employee target) {
        return new ShiftSwapResponse(
                request.getSwapRequestId(),
                request.getRequesterId(),
                requester == null ? null : requester.getEmployeeCode(),
                employeeName(requester),
                request.getTargetEmployeeId(),
                target == null ? null : target.getEmployeeCode(),
                employeeName(target),
                request.getRequesterAssignmentId(),
                request.getTargetAssignmentId(),
                request.getSwapDate(),
                request.getReason(),
                request.getRequestStatus(),
                request.getRequestedAt(),
                request.getReviewedBy(),
                request.getReviewedAt(),
                request.getReviewRemarks());
    }

    private String employeeName(Employee employee) {
        if (employee == null) {
            return null;
        }
        return (employee.getFirstName() + " " + employee.getLastName()).trim();
    }
}

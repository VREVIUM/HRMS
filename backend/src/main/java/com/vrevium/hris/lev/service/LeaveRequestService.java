package com.vrevium.hris.lev.service;

import com.vrevium.hris.att.repository.AttendanceRecordRepository;
import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.common.dto.PageResponse;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.lev.config.LeaveProperties;
import com.vrevium.hris.lev.dto.LeaveApplyRequest;
import com.vrevium.hris.lev.dto.LeaveApprovalResponse;
import com.vrevium.hris.lev.dto.LeaveCancelRequest;
import com.vrevium.hris.lev.dto.LeaveRequestDetailResponse;
import com.vrevium.hris.lev.dto.LeaveRequestPreviewResponse;
import com.vrevium.hris.lev.dto.LeaveRequestResponse;
import com.vrevium.hris.lev.dto.LeaveReviewRequest;
import com.vrevium.hris.lev.entity.LeaveApproval;
import com.vrevium.hris.lev.entity.LeaveBalance;
import com.vrevium.hris.lev.entity.LeavePolicy;
import com.vrevium.hris.lev.entity.LeaveRequest;
import com.vrevium.hris.lev.entity.LeaveType;
import com.vrevium.hris.lev.mapper.LeaveMapper;
import com.vrevium.hris.lev.repository.LeaveApprovalRepository;
import com.vrevium.hris.lev.repository.LeaveBalanceRepository;
import com.vrevium.hris.lev.repository.LeaveRequestRepository;
import com.vrevium.hris.lev.repository.LeaveTypeRepository;
import com.vrevium.hris.lev.validation.LeaveValidation;
import com.vrevium.hris.observability.HrisMetrics;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class LeaveRequestService {

    private static final BigDecimal HALF_DAY = new BigDecimal("0.50");

    private final LeaveRequestRepository requestRepository;
    private final LeaveTypeRepository typeRepository;
    private final LeaveBalanceRepository balanceRepository;
    private final LeaveApprovalRepository approvalRepository;
    private final EmployeeRepository employeeRepository;
    private final AttendanceRecordRepository attendanceRecordRepository;
    private final LeavePolicyService policyService;
    private final LeaveWorkingDayService workingDayService;
    private final LeaveAttendanceSyncService attendanceSyncService;
    private final LeaveBalanceService balanceService;
    private final LeaveAccessGuard accessGuard;
    private final LeaveProperties properties;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;
    private final HrisMetrics metrics;

    public LeaveRequestService(
            LeaveRequestRepository requestRepository,
            LeaveTypeRepository typeRepository,
            LeaveBalanceRepository balanceRepository,
            LeaveApprovalRepository approvalRepository,
            EmployeeRepository employeeRepository,
            AttendanceRecordRepository attendanceRecordRepository,
            LeavePolicyService policyService,
            LeaveWorkingDayService workingDayService,
            LeaveAttendanceSyncService attendanceSyncService,
            LeaveBalanceService balanceService,
            LeaveAccessGuard accessGuard,
            LeaveProperties properties,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor,
            AuditService auditService,
            HrisMetrics metrics) {
        this.requestRepository = requestRepository;
        this.typeRepository = typeRepository;
        this.balanceRepository = balanceRepository;
        this.approvalRepository = approvalRepository;
        this.employeeRepository = employeeRepository;
        this.attendanceRecordRepository = attendanceRecordRepository;
        this.policyService = policyService;
        this.workingDayService = workingDayService;
        this.attendanceSyncService = attendanceSyncService;
        this.balanceService = balanceService;
        this.accessGuard = accessGuard;
        this.properties = properties;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
        this.metrics = metrics;
    }

    public LeaveRequestDetailResponse apply(
            LeaveApplyRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String reason = LeaveValidation.requireReason(request.reason());

        return transactionCallback.executeInTenant(tenantId, () -> {
            Employee self = accessGuard.requireSelf(principal);
            LeaveType type = requireActiveType(request.leaveTypeId());
            Plan plan = plan(
                    tenantId,
                    self,
                    type,
                    request.startDate(),
                    request.endDate(),
                    Boolean.TRUE.equals(request.halfDay()),
                    request.halfDaySide());

            if (attendanceRecordRepository.existsStampInRange(
                    self.getEmployeeId(), plan.startDate(), plan.endDate())) {
                throw LeaveValidation.attendanceConflict();
            }
            attendanceSyncService.ensurePeriodsOpen(plan.workingDates());
            if (requestRepository.existsOverlapping(
                    self.getEmployeeId(), plan.startDate(), plan.endDate(), null)) {
                throw LeaveValidation.requestOverlap();
            }

            LeaveBalance balance = balanceRepository.findActiveByKey(
                    self.getEmployeeId(),
                    type.getLeaveTypeId(),
                    plan.startDate().getYear()).orElse(null);
            if (balance != null
                    && !plan.policy().isAllowsNegativeBalance()
                    && balance.getBalanceDays().compareTo(plan.totalDays()) < 0) {
                throw LeaveValidation.insufficientBalance(
                        balance.getBalanceDays(), plan.totalDays());
            }

            LeaveRequest entity = new LeaveRequest(
                    tenantId,
                    self.getEmployeeId(),
                    type.getLeaveTypeId(),
                    plan.startDate(),
                    plan.endDate(),
                    plan.halfDay(),
                    plan.halfDaySide(),
                    plan.totalDays(),
                    reason,
                    actorId);
            try {
                LeaveRequest saved = requestRepository.saveAndFlush(entity);
                auditService.record("LEAVE_APPLIED", "LEAVE_REQUEST",
                        saved.getLeaveRequestId(),
                        Map.of(
                                "employeeId", self.getEmployeeId(),
                                "leaveTypeId", type.getLeaveTypeId(),
                                "totalDays", saved.getTotalDays()));
                return detail(saved, self, type);
            } catch (DataIntegrityViolationException exception) {
                if (LeaveValidation.isExclusionViolation(exception)
                        || LeaveValidation.isUniqueViolation(exception)) {
                    throw LeaveValidation.requestOverlap();
                }
                throw exception;
            }
        });
    }

    /**
     * Read-only calculation used by the application form. It deliberately does
     * not check attendance or period locks because nothing is being written.
     */
    public LeaveRequestPreviewResponse preview(
            UUID leaveTypeId,
            LocalDate startDate,
            LocalDate endDate,
            boolean halfDay,
            String halfDaySide,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            Employee self = accessGuard.requireSelf(principal);
            LeaveType type = requireActiveType(leaveTypeId);
            Plan plan = plan(
                    tenantId,
                    self,
                    type,
                    startDate,
                    endDate,
                    halfDay,
                    halfDaySide);
            return new LeaveRequestPreviewResponse(
                    type.getLeaveTypeId(),
                    plan.startDate(),
                    plan.endDate(),
                    plan.halfDay(),
                    plan.halfDaySide(),
                    plan.totalDays(),
                    plan.workingDates());
        });
    }

    public PageResponse<LeaveRequestResponse> list(
            String status,
            UUID employeeId,
            UUID leaveTypeId,
            LocalDate from,
            LocalDate to,
            Pageable pageable,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        String normalizedStatus = LeaveValidation.normalizeStatus(status);
        if (from != null && to != null && from.isAfter(to)) {
            throw LeaveValidation.validationError(
                    "The from date must be on or before the to date");
        }

        return transactionCallback.executeInTenant(tenantId, () -> {
            Page<LeaveRequest> page;
            if (employeeId != null) {
                Employee target = loadEmployee(employeeId);
                accessGuard.requireRequestRead(target, principal);
                page = requestRepository.searchTenant(
                        normalizedStatus, employeeId, leaveTypeId, from, to, pageable);
            } else if (accessGuard.hasAuthority(LeaveAccessGuard.REQUEST_READ)) {
                page = requestRepository.searchTenant(
                        normalizedStatus, null, leaveTypeId, from, to, pageable);
            } else if (accessGuard.hasAuthority(LeaveAccessGuard.REQUEST_TEAM_READ)) {
                Set<UUID> reports = accessGuard.requestEmployeeIds(principal);
                if (reports.isEmpty()) {
                    page = new PageImpl<>(List.of(), pageable, 0);
                } else {
                    page = requestRepository.searchScoped(
                            reports,
                            normalizedStatus,
                            null,
                            leaveTypeId,
                            from,
                            to,
                            pageable);
                }
            } else {
                Employee self = accessGuard.requireSelf(principal);
                page = requestRepository.searchTenant(
                        normalizedStatus,
                        self.getEmployeeId(),
                        leaveTypeId,
                        from,
                        to,
                        pageable);
            }

            Map<UUID, Employee> employees = employeeMap(page.getContent());
            Map<UUID, LeaveType> types = typeMap(page.getContent());
            List<LeaveRequestResponse> content = page.getContent().stream()
                    .map(request -> LeaveMapper.toResponse(
                            request,
                            employees.get(request.getEmployeeId()),
                            types.get(request.getLeaveTypeId())))
                    .toList();
            return PageResponse.of(page, content);
        });
    }

    public LeaveRequestDetailResponse get(UUID requestId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            LeaveRequest request = loadRequest(requestId);
            Employee employee = loadEmployee(request.getEmployeeId());
            accessGuard.requireRequestRead(employee, principal);
            LeaveType type = typeRepository.findActiveById(request.getLeaveTypeId())
                    .orElse(null);
            return detail(request, employee, type);
        });
    }

    /**
     * Single-stage approval. The reviewer may be an assigned manager in the
     * reporting chain or an HR administrator holding tenant-wide request read.
     * Self-approval is blocked unless explicitly enabled in configuration.
     */
    public LeaveRequestDetailResponse approve(
            UUID requestId,
            LeaveReviewRequest reviewRequest,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String reviewRemarks = LeaveValidation.normalizeOptional(
                reviewRequest == null ? null : reviewRequest.reviewRemarks());

        return transactionCallback.executeInTenant(tenantId, () -> {
            LeaveRequest request = loadRequestForUpdate(requestId);
            requirePending(request);
            Employee employee = loadEmployee(request.getEmployeeId());
            accessGuard.requireRequestReview(employee, principal);
            LeaveType type = typeRepository.findActiveById(request.getLeaveTypeId())
                    .orElse(null);
            if (type == null) {
                throw LeaveValidation.notFound("Leave type");
            }
            LeavePolicy policy = policyService.applicablePolicy(
                    request.getLeaveTypeId(),
                    employee.getWorkLocationId(),
                    request.getStartDate());
            List<LocalDate> workingDates = workingDayService.workingDates(
                    tenantId, employee, request.getStartDate(), request.getEndDate());
            if (workingDates.isEmpty()) {
                throw LeaveValidation.noWorkingDays();
            }
            BigDecimal storedTotalDays = request.getTotalDays();
            BigDecimal approvalTotalDays = request.isHalfDay()
                    ? HALF_DAY
                    : BigDecimal.valueOf(workingDates.size())
                            .setScale(2, RoundingMode.UNNECESSARY);
            attendanceSyncService.ensurePeriodsOpen(workingDates);
            if (attendanceRecordRepository.existsStampInRange(
                    employee.getEmployeeId(),
                    request.getStartDate(),
                    request.getEndDate())) {
                throw LeaveValidation.attendanceConflict();
            }

            balanceService.deduct(
                    tenantId,
                    employee,
                    request.getLeaveTypeId(),
                    policy,
                    request.getStartDate().getYear(),
                    request.getLeaveRequestId(),
                    approvalTotalDays,
                    request.getStartDate(),
                    actorId);
            attendanceSyncService.markOnLeave(
                    tenantId, employee, request, type, workingDates, actorId);

            Instant reviewedAt = Instant.now();
            request.updateTotalDays(approvalTotalDays, actorId);
            request.approve(actorId, reviewedAt, reviewRemarks, actorId);
            LeaveRequest saved = requestRepository.saveAndFlush(request);
            approvalRepository.saveAndFlush(new LeaveApproval(
                    tenantId,
                    saved.getLeaveRequestId(),
                    LeaveApproval.ACTION_APPROVED,
                    actorId,
                    reviewedAt,
                    approvalRemarks(reviewRemarks, storedTotalDays, approvalTotalDays)));
            auditService.record("LEAVE_APPROVED", "LEAVE_REQUEST",
                    saved.getLeaveRequestId(),
                    Map.of(
                            "employeeId", employee.getEmployeeId(),
                            "leaveTypeId", saved.getLeaveTypeId(),
                            "totalDays", approvalTotalDays));
            metrics.leaveApproved();
            return detail(saved, employee, type);
        });
    }

    public LeaveRequestDetailResponse reject(
            UUID requestId,
            LeaveReviewRequest reviewRequest,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String reviewRemarks = LeaveValidation.normalizeOptional(
                reviewRequest == null ? null : reviewRequest.reviewRemarks());

        return transactionCallback.executeInTenant(tenantId, () -> {
            LeaveRequest request = loadRequestForUpdate(requestId);
            requirePending(request);
            Employee employee = loadEmployee(request.getEmployeeId());
            accessGuard.requireRequestReview(employee, principal);
            LeaveType type = typeRepository.findActiveById(request.getLeaveTypeId())
                    .orElse(null);
            Instant reviewedAt = Instant.now();
            request.reject(actorId, reviewedAt, reviewRemarks, actorId);
            LeaveRequest saved = requestRepository.saveAndFlush(request);
            approvalRepository.saveAndFlush(new LeaveApproval(
                    tenantId,
                    saved.getLeaveRequestId(),
                    LeaveApproval.ACTION_REJECTED,
                    actorId,
                    reviewedAt,
                    reviewRemarks));
            auditService.record("LEAVE_REJECTED", "LEAVE_REQUEST",
                    saved.getLeaveRequestId(),
                    Map.of("employeeId", employee.getEmployeeId()));
            metrics.leaveRejected();
            return detail(saved, employee, type);
        });
    }

    /**
     * Employees withdraw pending requests only. Withdrawing an approved
     * request would need a balance refund and attendance reversal; the README
     * scopes cancellation to pending requests, so the approved path is
     * deliberately rejected instead of silently leaving inconsistent data.
     */
    public LeaveRequestDetailResponse cancel(
            UUID requestId,
            LeaveCancelRequest cancelRequest,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        String reason = LeaveValidation.normalizeOptional(
                cancelRequest == null ? null : cancelRequest.cancellationReason());

        return transactionCallback.executeInTenant(tenantId, () -> {
            LeaveRequest request = loadRequestForUpdate(requestId);
            requirePending(request);
            Employee self = accessGuard.requireSelf(principal);
            if (!self.getEmployeeId().equals(request.getEmployeeId())) {
                throw new BusinessException(
                        HttpStatus.FORBIDDEN,
                        "FORBIDDEN",
                        "You can only cancel your own leave requests");
            }
            Instant cancelledAt = Instant.now();
            request.cancel(actorId, cancelledAt, reason, actorId);
            LeaveRequest saved = requestRepository.saveAndFlush(request);
            approvalRepository.saveAndFlush(new LeaveApproval(
                    tenantId,
                    saved.getLeaveRequestId(),
                    LeaveApproval.ACTION_CANCELLED,
                    actorId,
                    cancelledAt,
                    reason));
            auditService.record("LEAVE_CANCELLED", "LEAVE_REQUEST",
                    saved.getLeaveRequestId(),
                    Map.of("employeeId", saved.getEmployeeId()));
            LeaveType type = typeRepository.findActiveById(saved.getLeaveTypeId())
                    .orElse(null);
            return detail(saved, self, type);
        });
    }

    private Plan plan(
            UUID tenantId,
            Employee employee,
            LeaveType type,
            LocalDate startDate,
            LocalDate endDate,
            boolean halfDay,
            String halfDaySide) {
        if (startDate == null || endDate == null) {
            throw LeaveValidation.validationError("Start and end dates are required");
        }
        if (startDate.isAfter(endDate)) {
            throw LeaveValidation.validationError(
                    "The start date must be on or before the end date");
        }
        boolean singleDay = startDate.equals(endDate);
        String normalizedSide = LeaveValidation.normalizeHalfDaySide(halfDaySide);
        if (halfDay && (!singleDay || normalizedSide == null)) {
            throw LeaveValidation.halfDayRequiresSingleDay();
        }
        if (!halfDay && normalizedSide != null) {
            throw LeaveValidation.validationError(
                    "A half-day side is only allowed when half-day is selected");
        }

        LocalDate today = workingDayService.tenantToday(tenantId);
        LocalDate earliest = today.minusDays(properties.getMaxLookbackDays());
        if (startDate.isBefore(earliest)) {
            throw LeaveValidation.maxLookbackDays(properties.getMaxLookbackDays());
        }
        long span = ChronoUnit.DAYS.between(startDate, endDate) + 1;
        if (span > properties.getMaxRequestDays()) {
            throw LeaveValidation.maxRequestDays(properties.getMaxRequestDays());
        }
        if (startDate.getYear() != endDate.getYear()) {
            throw LeaveValidation.crossYearNotAllowed();
        }

        LeavePolicy policy = policyService.applicablePolicy(
                type.getLeaveTypeId(), employee.getWorkLocationId(), startDate);
        if (halfDay && !policy.isHalfDayAllowed()) {
            throw LeaveValidation.halfDayNotAllowed();
        }
        List<LocalDate> workingDates = workingDayService.workingDates(
                tenantId, employee, startDate, endDate);
        if (workingDates.isEmpty()) {
            throw LeaveValidation.noWorkingDays();
        }
        if (halfDay && !workingDates.contains(startDate)) {
            throw LeaveValidation.noWorkingDays();
        }

        BigDecimal totalDays = halfDay
                ? HALF_DAY
                : BigDecimal.valueOf(workingDates.size())
                        .setScale(2, RoundingMode.UNNECESSARY);
        if (!halfDay
                && policy.getMaxConsecutiveDays() != null
                && totalDays.compareTo(
                        BigDecimal.valueOf(policy.getMaxConsecutiveDays())) > 0) {
            throw LeaveValidation.maxConsecutiveDays(policy.getMaxConsecutiveDays());
        }
        return new Plan(
                startDate,
                endDate,
                halfDay,
                halfDay ? normalizedSide : null,
                totalDays,
                workingDates,
                policy);
    }

    private String approvalRemarks(
            String reviewRemarks,
            BigDecimal storedTotalDays,
            BigDecimal approvalTotalDays) {
        if (storedTotalDays.compareTo(approvalTotalDays) == 0) {
            return reviewRemarks;
        }
        String delta = "Total days adjusted from "
                + storedTotalDays.toPlainString()
                + " to "
                + approvalTotalDays.toPlainString()
                + " at approval";
        return reviewRemarks == null ? delta : reviewRemarks + " (" + delta + ")";
    }

    private LeaveType requireActiveType(UUID leaveTypeId) {
        if (leaveTypeId == null) {
            throw LeaveValidation.validationError("Leave type is required");
        }
        LeaveType type = typeRepository.findActiveById(leaveTypeId)
                .orElseThrow(() -> LeaveValidation.notFound("Leave type"));
        if (!type.isActive()) {
            throw LeaveValidation.validationError("The selected leave type is inactive");
        }
        return type;
    }

    private void requirePending(LeaveRequest request) {
        if (!LeaveRequest.STATUS_PENDING.equals(request.getRequestStatus())) {
            throw LeaveValidation.requestNotPending();
        }
    }

    private LeaveRequest loadRequest(UUID requestId) {
        return requestRepository.findActiveById(requestId)
                .orElseThrow(() -> LeaveValidation.notFound("Leave request"));
    }

    private LeaveRequest loadRequestForUpdate(UUID requestId) {
        return requestRepository.findActiveByIdForUpdate(requestId)
                .orElseThrow(() -> LeaveValidation.notFound("Leave request"));
    }

    private Employee loadEmployee(UUID employeeId) {
        return employeeRepository.findActiveById(employeeId)
                .orElseThrow(() -> LeaveValidation.notFound("Employee"));
    }

    private LeaveRequestDetailResponse detail(
            LeaveRequest request, Employee employee, LeaveType type) {
        List<LeaveApprovalResponse> approvals = approvalRepository
                .findForRequest(request.getLeaveRequestId()).stream()
                .map(LeaveMapper::toResponse)
                .toList();
        return new LeaveRequestDetailResponse(
                LeaveMapper.toResponse(request, employee, type), approvals);
    }

    private Map<UUID, Employee> employeeMap(List<LeaveRequest> requests) {
        Set<UUID> ids = new HashSet<>();
        for (LeaveRequest request : requests) {
            ids.add(request.getEmployeeId());
        }
        Map<UUID, Employee> employees = new HashMap<>();
        if (!ids.isEmpty()) {
            for (Employee employee : employeeRepository.findActiveByIds(ids)) {
                employees.put(employee.getEmployeeId(), employee);
            }
        }
        return employees;
    }

    private Map<UUID, LeaveType> typeMap(List<LeaveRequest> requests) {
        Set<UUID> ids = new HashSet<>();
        for (LeaveRequest request : requests) {
            ids.add(request.getLeaveTypeId());
        }
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<UUID, LeaveType> types = new HashMap<>();
        for (LeaveType type : typeRepository.findAllById(ids)) {
            types.put(type.getLeaveTypeId(), type);
        }
        return types;
    }

    private record Plan(
            LocalDate startDate,
            LocalDate endDate,
            boolean halfDay,
            String halfDaySide,
            BigDecimal totalDays,
            List<LocalDate> workingDates,
            LeavePolicy policy) {
    }
}

package com.vrevium.hris.dashboard.service;

import com.vrevium.hris.att.entity.AttendanceHistory;
import com.vrevium.hris.att.repository.AttendanceHistoryRepository;
import com.vrevium.hris.att.repository.AttendanceHolidayRepository;
import com.vrevium.hris.att.repository.AttendanceRecordRepository;
import com.vrevium.hris.att.repository.AttendanceRegularizationRequestRepository;
import com.vrevium.hris.att.service.AttendanceCalculationService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.dashboard.dto.AdminDashboardResponse;
import com.vrevium.hris.dashboard.dto.AttendanceToday;
import com.vrevium.hris.dashboard.dto.EmployeeTotals;
import com.vrevium.hris.dashboard.dto.LeaveSummary;
import com.vrevium.hris.dashboard.dto.RecentActivity;
import com.vrevium.hris.dashboard.dto.UpcomingHoliday;
import com.vrevium.hris.dashboard.mapper.DashboardMapper;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.entity.EmployeeHistory;
import com.vrevium.hris.emp.repository.EmployeeHistoryRepository;
import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.lev.entity.LeaveApproval;
import com.vrevium.hris.lev.repository.LeaveApprovalRepository;
import com.vrevium.hris.lev.repository.LeaveRequestRepository;
import com.vrevium.hris.org.repository.WorkLocationRepository;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.entity.TenantUser;
import com.vrevium.hris.tenant.repository.TenantUserRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Tenant administration dashboard (Phase 8).
 *
 * <p>Read-only aggregation. Every count is one grouped or scalar query; there
 * is no per-employee loop. Sections the caller lacks permission for are null
 * rather than hidden in the client (D-49).</p>
 */
@Service
public class AdminDashboardService {

    private static final int UPCOMING_HOLIDAY_DAYS = 30;
    private static final int RECENT_ACTIVITY_LIMIT = 20;
    private static final String PENDING = "PENDING";

    private final EmployeeRepository employeeRepository;
    private final AttendanceRecordRepository attendanceRecordRepository;
    private final AttendanceHolidayRepository attendanceHolidayRepository;
    private final AttendanceRegularizationRequestRepository regularizationRepository;
    private final LeaveRequestRepository leaveRequestRepository;
    private final EmployeeHistoryRepository employeeHistoryRepository;
    private final AttendanceHistoryRepository attendanceHistoryRepository;
    private final LeaveApprovalRepository leaveApprovalRepository;
    private final WorkLocationRepository workLocationRepository;
    private final TenantUserRepository tenantUserRepository;
    private final AttendanceCalculationService calculation;
    private final DashboardAccessGuard accessGuard;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;

    public AdminDashboardService(
            EmployeeRepository employeeRepository,
            AttendanceRecordRepository attendanceRecordRepository,
            AttendanceHolidayRepository attendanceHolidayRepository,
            AttendanceRegularizationRequestRepository regularizationRepository,
            LeaveRequestRepository leaveRequestRepository,
            EmployeeHistoryRepository employeeHistoryRepository,
            AttendanceHistoryRepository attendanceHistoryRepository,
            LeaveApprovalRepository leaveApprovalRepository,
            WorkLocationRepository workLocationRepository,
            TenantUserRepository tenantUserRepository,
            AttendanceCalculationService calculation,
            DashboardAccessGuard accessGuard,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor) {
        this.employeeRepository = employeeRepository;
        this.attendanceRecordRepository = attendanceRecordRepository;
        this.attendanceHolidayRepository = attendanceHolidayRepository;
        this.regularizationRepository = regularizationRepository;
        this.leaveRequestRepository = leaveRequestRepository;
        this.employeeHistoryRepository = employeeHistoryRepository;
        this.attendanceHistoryRepository = attendanceHistoryRepository;
        this.leaveApprovalRepository = leaveApprovalRepository;
        this.workLocationRepository = workLocationRepository;
        this.tenantUserRepository = tenantUserRepository;
        this.calculation = calculation;
        this.accessGuard = accessGuard;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
    }

    public AdminDashboardResponse getDashboard(AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            LocalDate today = calculation.tenantToday(tenantId);
            boolean employeeRead = accessGuard.hasAuthority(DashboardAccessGuard.EMPLOYEE_READ);
            boolean attendanceRead = accessGuard.hasAuthority(DashboardAccessGuard.ATTENDANCE_READ);
            boolean leaveRead = accessGuard.hasAuthority(DashboardAccessGuard.LEAVE_REQUEST_READ);
            boolean regularizationRead = accessGuard.hasAuthority(
                    DashboardAccessGuard.ATTENDANCE_REGULARIZATION_READ);

            return new AdminDashboardResponse(
                    employeeRead ? employeeTotals() : null,
                    attendanceRead ? attendanceToday(today) : null,
                    leaveRead ? leaveSummary(today) : null,
                    attendanceRead ? upcomingHolidays(today) : null,
                    regularizationRead
                            ? regularizationRepository.countByRequestStatusAndIsDeletedFalse(PENDING)
                            : null,
                    employeeRead ? recentActivity() : null);
        });
    }

    private EmployeeTotals employeeTotals() {
        Map<String, Long> counts = new HashMap<>();
        for (Object[] row : employeeRepository.countByEmploymentStatus()) {
            counts.put((String) row[0], ((Number) row[1]).longValue());
        }
        long total = counts.values().stream().mapToLong(Long::longValue).sum();
        return new EmployeeTotals(
                total,
                counts.getOrDefault(Employee.STATUS_ACTIVE, 0L),
                counts.getOrDefault(Employee.STATUS_INACTIVE, 0L),
                counts.getOrDefault(Employee.STATUS_ON_NOTICE, 0L));
    }

    private AttendanceToday attendanceToday(LocalDate today) {
        Map<String, Long> counts = statusCounts(
                attendanceRecordRepository.countByStatusForDate(today));
        return new AttendanceToday(
                today,
                counts.getOrDefault("PRESENT", 0L)
                        + counts.getOrDefault("WORK_FROM_HOME", 0L),
                counts.getOrDefault("WORK_FROM_HOME", 0L),
                counts.getOrDefault("HALF_DAY", 0L),
                counts.getOrDefault("ABSENT", 0L),
                counts.getOrDefault("ON_LEAVE", 0L),
                counts.getOrDefault("WEEKLY_OFF", 0L),
                counts.getOrDefault("HOLIDAY", 0L),
                counts.getOrDefault("NOT_MARKED", 0L));
    }

    private LeaveSummary leaveSummary(LocalDate today) {
        LocalDate monthStart = today.withDayOfMonth(1);
        LocalDate monthEnd = today.withDayOfMonth(today.lengthOfMonth());
        return new LeaveSummary(
                leaveRequestRepository.countByRequestStatusAndIsDeletedFalse(PENDING),
                leaveRequestRepository.countApprovedStartingBetween(monthStart, monthEnd),
                leaveRequestRepository.countEmployeesOnLeaveOn(today));
    }

    private List<UpcomingHoliday> upcomingHolidays(LocalDate today) {
        // A global holiday and a location holiday can share a date; the admin
        // view is tenant-wide, so each calendar date is reported once.
        Map<LocalDate, com.vrevium.hris.att.entity.AttendanceHoliday> byDate =
                new java.util.LinkedHashMap<>();
        for (var holiday : attendanceHolidayRepository.search(
                today, today.plusDays(UPCOMING_HOLIDAY_DAYS), null)) {
            byDate.putIfAbsent(holiday.getHolidayDate(), holiday);
        }
        var holidays = new ArrayList<>(byDate.values());
        Set<UUID> locationIds = holidays.stream()
                .map(holiday -> holiday.getApplicableWorkLocationId())
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, String> locationNames = locationIds.isEmpty()
                ? Map.of()
                : workLocationRepository.findAllById(locationIds).stream()
                        .collect(Collectors.toMap(
                                location -> location.getWorkLocationId(),
                                location -> location.getWorkLocationName()));
        return holidays.stream()
                .map(holiday -> DashboardMapper.toUpcomingHoliday(
                        holiday,
                        holiday.getApplicableWorkLocationId() == null
                                ? null
                                : locationNames.get(holiday.getApplicableWorkLocationId())))
                .toList();
    }

    /**
     * Unions the three append-only history tables, newest first, capped at 20
     * events. Phase 9 replaces this with the dedicated audit log (D-50).
     */
    private List<RecentActivity> recentActivity() {
        PageRequest limit = PageRequest.of(0, RECENT_ACTIVITY_LIMIT);
        List<RecentActivity> events = new ArrayList<>();

        for (EmployeeHistory history : employeeHistoryRepository.findRecent(limit)) {
            events.add(new RecentActivity(
                    "EMPLOYEE_CHANGED",
                    history.getCreatedAt(),
                    history.getChangedBy(),
                    null,
                    "Employee record changed (" + history.getChangeType() + ")",
                    history.getEmployeeId(),
                    "EMPLOYEE"));
        }
        for (AttendanceHistory history : attendanceHistoryRepository.findRecent(limit)) {
            events.add(new RecentActivity(
                    "ATTENDANCE_CHANGED",
                    history.getCreatedAt(),
                    history.getChangedBy(),
                    null,
                    "Attendance changed (" + history.getChangeType() + ")",
                    history.getAttendanceId(),
                    "ATTENDANCE"));
        }
        for (LeaveApproval approval : leaveApprovalRepository.findRecent(limit)) {
            events.add(new RecentActivity(
                    "LEAVE_DECIDED",
                    approval.getActedAt(),
                    approval.getActedBy(),
                    null,
                    "Leave request " + approval.getAction().toLowerCase(),
                    approval.getLeaveRequestId(),
                    "LEAVE_REQUEST"));
        }

        Map<UUID, String> actorNames = actorNames(events);
        return events.stream()
                .map(event -> new RecentActivity(
                        event.eventType(),
                        event.occurredAt(),
                        event.actorUserId(),
                        actorNames.get(event.actorUserId()),
                        event.summary(),
                        event.referenceId(),
                        event.referenceType()))
                .sorted(Comparator.comparing(
                        RecentActivity::occurredAt,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .limit(RECENT_ACTIVITY_LIMIT)
                .toList();
    }

    private Map<UUID, String> actorNames(List<RecentActivity> events) {
        Set<UUID> actorIds = events.stream()
                .map(RecentActivity::actorUserId)
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toCollection(HashSet::new));
        if (actorIds.isEmpty()) {
            return Map.of();
        }
        return tenantUserRepository.findAllById(actorIds).stream()
                .collect(Collectors.toMap(
                        TenantUser::getTenantUserId,
                        TenantUser::getDisplayName,
                        (first, second) -> first));
    }

    private Map<String, Long> statusCounts(List<Object[]> rows) {
        Map<String, Long> counts = new HashMap<>();
        for (Object[] row : rows) {
            counts.put((String) row[0], ((Number) row[1]).longValue());
        }
        return counts;
    }
}

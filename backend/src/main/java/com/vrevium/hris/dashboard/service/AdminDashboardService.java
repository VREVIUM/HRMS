package com.vrevium.hris.dashboard.service;

import com.vrevium.hris.att.repository.AttendanceHolidayRepository;
import com.vrevium.hris.att.repository.AttendanceRecordRepository;
import com.vrevium.hris.att.repository.AttendanceRegularizationRequestRepository;
import com.vrevium.hris.att.service.AttendanceCalculationService;
import com.vrevium.hris.audit.entity.AuditEvent;
import com.vrevium.hris.audit.repository.AuditEventRepository;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.dashboard.dto.AdminDashboardResponse;
import com.vrevium.hris.dashboard.dto.AttendanceToday;
import com.vrevium.hris.dashboard.dto.AttendanceTrendPoint;
import com.vrevium.hris.dashboard.dto.EmployeeTotals;
import com.vrevium.hris.dashboard.dto.LeaveByType;
import com.vrevium.hris.dashboard.dto.LeaveSummary;
import com.vrevium.hris.dashboard.dto.RecentActivity;
import com.vrevium.hris.dashboard.dto.SetupProgress;
import com.vrevium.hris.dashboard.dto.UpcomingHoliday;
import com.vrevium.hris.dashboard.mapper.DashboardMapper;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.lev.entity.LeaveType;
import com.vrevium.hris.lev.repository.LeaveRequestRepository;
import com.vrevium.hris.lev.repository.LeaveTypeRepository;
import com.vrevium.hris.org.repository.DepartmentRepository;
import com.vrevium.hris.org.repository.DesignationRepository;
import com.vrevium.hris.org.repository.WorkLocationRepository;
import com.vrevium.hris.shift.repository.ShiftRepository;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.entity.TenantUser;
import com.vrevium.hris.tenant.repository.TenantUserRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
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
    private static final int ATTENDANCE_TREND_DAYS = 7;
    private static final String PENDING = "PENDING";

    private final EmployeeRepository employeeRepository;
    private final AttendanceRecordRepository attendanceRecordRepository;
    private final AttendanceHolidayRepository attendanceHolidayRepository;
    private final AttendanceRegularizationRequestRepository regularizationRepository;
    private final LeaveRequestRepository leaveRequestRepository;
    private final AuditEventRepository auditEventRepository;
    private final WorkLocationRepository workLocationRepository;
    private final DepartmentRepository departmentRepository;
    private final DesignationRepository designationRepository;
    private final LeaveTypeRepository leaveTypeRepository;
    private final ShiftRepository shiftRepository;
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
            AuditEventRepository auditEventRepository,
            WorkLocationRepository workLocationRepository,
            DepartmentRepository departmentRepository,
            DesignationRepository designationRepository,
            LeaveTypeRepository leaveTypeRepository,
            ShiftRepository shiftRepository,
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
        this.auditEventRepository = auditEventRepository;
        this.workLocationRepository = workLocationRepository;
        this.departmentRepository = departmentRepository;
        this.designationRepository = designationRepository;
        this.leaveTypeRepository = leaveTypeRepository;
        this.shiftRepository = shiftRepository;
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

            EmployeeTotals employees = employeeRead ? employeeTotals() : null;
            // One active-roster count feeds both today's "not marked" figure and
            // the derived remainder on every point of the trend.
            long activeWorkforce = attendanceRead
                    ? employeeRepository.countActiveWorkforce()
                    : 0L;

            return new AdminDashboardResponse(
                    employees,
                    employees == null ? null : setupProgress(employees),
                    attendanceRead ? attendanceToday(today, activeWorkforce) : null,
                    attendanceRead ? attendanceTrend(today, activeWorkforce) : null,
                    leaveRead ? leaveSummary(today) : null,
                    leaveRead ? leaveByType(today) : null,
                    attendanceRead ? upcomingHolidays(today) : null,
                    regularizationRead
                            ? regularizationRepository.countByRequestStatusAndIsDeletedFalse(PENDING)
                            : null,
                    employeeRead ? recentActivity(tenantId) : null);
        });
    }

    private EmployeeTotals employeeTotals() {
        Map<String, Long> counts = new HashMap<>();
        for (Object[] row : employeeRepository.countByEmploymentStatus()) {
            counts.put((String) row[0], ((Number) row[1]).longValue());
        }
        long total = counts.values().stream().mapToLong(Long::longValue).sum();
        long active = counts.getOrDefault(Employee.STATUS_ACTIVE, 0L);
        long inactive = counts.getOrDefault(Employee.STATUS_INACTIVE, 0L);
        long onNotice = counts.getOrDefault(Employee.STATUS_ON_NOTICE, 0L);
        // BE-002: the four cards must always sum to the total. README §7.3
        // closes the status set, so the remainder is exactly terminations.
        long terminated = Math.max(0L, total - active - inactive - onNotice);
        return new EmployeeTotals(total, active, inactive, onNotice, terminated);
    }

    /**
     * BE-001: "not marked yet" is derived from the active roster rather than
     * from stored NOT_MARKED rows, which only the (disabled by default)
     * auto-absent job writes. A working morning with no records therefore reads
     * as "40 not marked", not "nobody is here". An explicitly recorded status
     * is never relabelled: ABSENT stays ABSENT and the remainder is the only
     * derived figure.
     */
    private AttendanceToday attendanceToday(LocalDate today, long activeWorkforce) {
        Map<String, Long> counts = statusCounts(
                attendanceRecordRepository.countByStatusForDate(today));
        long workFromHome = counts.getOrDefault("WORK_FROM_HOME", 0L);
        long present = counts.getOrDefault("PRESENT", 0L) + workFromHome;
        long halfDays = counts.getOrDefault("HALF_DAY", 0L);
        long absent = counts.getOrDefault("ABSENT", 0L);
        long onLeave = counts.getOrDefault("ON_LEAVE", 0L);
        long weeklyOff = counts.getOrDefault("WEEKLY_OFF", 0L);
        long holiday = counts.getOrDefault("HOLIDAY", 0L);
        long marked = present + halfDays + absent + onLeave + weeklyOff + holiday;
        long notMarked = Math.max(0L, activeWorkforce - marked);
        return new AttendanceToday(
                today, present, workFromHome, halfDays, absent, onLeave,
                weeklyOff, holiday, notMarked);
    }

    /**
     * DASH-005: the four counts the onboarding checklist needs. Each is one
     * scalar query, so the card works on an empty tenant without loading lists.
     */
    private SetupProgress setupProgress(EmployeeTotals employees) {
        return new SetupProgress(
                employees.totalEmployees(),
                departmentRepository.countByIsDeletedFalse(),
                designationRepository.countByIsDeletedFalse(),
                workLocationRepository.countByIsDeletedFalse(),
                leaveTypeRepository.countByIsDeletedFalseAndIsActiveTrue(),
                shiftRepository.countByIsDeletedFalse());
    }

    /**
     * DASH-006: seven tenant-local days ending today. One grouped query covers
     * the window; every day is present even when no attendance was recorded, so
     * the chart can render a real zero instead of a gap.
     */
    private List<AttendanceTrendPoint> attendanceTrend(
            LocalDate today, long activeWorkforce) {
        LocalDate from = today.minusDays(ATTENDANCE_TREND_DAYS - 1L);
        Map<LocalDate, Map<String, Long>> byDate = new HashMap<>();
        for (Object[] row : attendanceRecordRepository.countByStatusBetween(from, today)) {
            LocalDate date = (LocalDate) row[0];
            byDate.computeIfAbsent(date, key -> new HashMap<>())
                    .put((String) row[1], ((Number) row[2]).longValue());
        }

        List<AttendanceTrendPoint> points = new ArrayList<>(ATTENDANCE_TREND_DAYS);
        for (int offset = 0; offset < ATTENDANCE_TREND_DAYS; offset++) {
            LocalDate date = from.plusDays(offset);
            Map<String, Long> counts = byDate.getOrDefault(date, Map.of());
            long workFromHome = counts.getOrDefault("WORK_FROM_HOME", 0L);
            long present = counts.getOrDefault("PRESENT", 0L) + workFromHome;
            long absent = counts.getOrDefault("ABSENT", 0L);
            long onLeave = counts.getOrDefault("ON_LEAVE", 0L);
            long marked = present
                    + counts.getOrDefault("HALF_DAY", 0L)
                    + absent
                    + onLeave
                    + counts.getOrDefault("WEEKLY_OFF", 0L)
                    + counts.getOrDefault("HOLIDAY", 0L);
            points.add(new AttendanceTrendPoint(
                    date, present, absent, onLeave,
                    Math.max(0L, activeWorkforce - marked)));
        }
        return points;
    }

    /**
     * DASH-006: approved leave starting in the current month, grouped by leave
     * type. The same month window as {@code leave.approvedThisMonth} keeps the
     * chart total equal to that card.
     */
    private List<LeaveByType> leaveByType(LocalDate today) {
        LocalDate monthStart = today.withDayOfMonth(1);
        LocalDate monthEnd = today.withDayOfMonth(today.lengthOfMonth());
        List<Object[]> rows = leaveRequestRepository
                .countApprovedByLeaveTypeBetween(monthStart, monthEnd);
        if (rows.isEmpty()) {
            return List.of();
        }
        Set<UUID> typeIds = rows.stream()
                .map(row -> (UUID) row[0])
                .collect(Collectors.toSet());
        Map<UUID, LeaveType> types = leaveTypeRepository.findAllById(typeIds).stream()
                .collect(Collectors.toMap(LeaveType::getLeaveTypeId, Function.identity()));

        return rows.stream()
                .map(row -> {
                    UUID typeId = (UUID) row[0];
                    LeaveType type = types.get(typeId);
                    return new LeaveByType(
                            typeId,
                            type == null ? null : type.getLeaveTypeCode(),
                            type == null ? null : type.getLeaveTypeName(),
                            ((Number) row[1]).longValue(),
                            new BigDecimal(row[2].toString()));
                })
                .sorted(Comparator.comparing(LeaveByType::days).reversed())
                .toList();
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
     * Phase 9 D-50 delivery: reads the newest audit events instead of the
     * Phase 8 history union. The audit query is tenant-filtered explicitly
     * in addition to RLS.
     */
    private List<RecentActivity> recentActivity(UUID tenantId) {
        PageRequest limit = PageRequest.of(0, RECENT_ACTIVITY_LIMIT,
                Sort.by(Sort.Direction.DESC, "occurredAt"));
        List<AuditEvent> events = auditEventRepository
                .findByTenantId(tenantId, limit)
                .getContent();
        Map<UUID, String> actorNames = actorNames(events);
        return events.stream()
                .map(event -> new RecentActivity(
                        event.getAction(),
                        event.getOccurredAt(),
                        event.getActorUserId(),
                        event.getActorUserId() == null
                                ? null
                                : actorNames.get(event.getActorUserId()),
                        summary(event),
                        event.getEntityId(),
                        event.getEntityType()))
                .toList();
    }

    /**
     * DASH-012: a readable phrase instead of "Employee created (EMPLOYEE)".
     * The client refines known event types with the actor name and links the
     * reference; this stays the fallback for low-level events.
     */
    private String summary(AuditEvent event) {
        String words = event.getAction().replace('_', ' ').toLowerCase(java.util.Locale.ROOT);
        return Character.toUpperCase(words.charAt(0)) + words.substring(1);
    }

    private Map<UUID, String> actorNames(List<AuditEvent> events) {
        Set<UUID> actorIds = events.stream()
                .map(AuditEvent::getActorUserId)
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

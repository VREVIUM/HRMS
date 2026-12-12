package com.vrevium.hris.config;

import com.vrevium.hris.emp.dto.EmployeeRequest;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.service.EmployeeService;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.lev.dto.LeaveApplyRequest;
import com.vrevium.hris.lev.dto.LeaveBalanceInitializeResponse;
import com.vrevium.hris.lev.entity.LeaveType;
import com.vrevium.hris.lev.repository.LeaveRequestRepository;
import com.vrevium.hris.lev.repository.LeaveTypeRepository;
import com.vrevium.hris.lev.service.LeaveBalanceService;
import com.vrevium.hris.lev.service.LeaveRequestService;
import com.vrevium.hris.org.dto.BranchRequest;
import com.vrevium.hris.org.dto.BranchResponse;
import com.vrevium.hris.org.dto.DepartmentRequest;
import com.vrevium.hris.org.dto.DepartmentResponse;
import com.vrevium.hris.org.dto.DesignationRequest;
import com.vrevium.hris.org.dto.DesignationResponse;
import com.vrevium.hris.org.dto.OrgDepthDtos.TeamMemberRequest;
import com.vrevium.hris.org.dto.OrgDepthDtos.TeamMemberResponse;
import com.vrevium.hris.org.dto.OrgDepthDtos.TeamRequest;
import com.vrevium.hris.org.dto.OrgDepthDtos.TeamResponse;
import com.vrevium.hris.org.dto.OrganizationProfileResponse;
import com.vrevium.hris.org.dto.OrganizationProfileUpdateRequest;
import com.vrevium.hris.org.dto.WorkLocationRequest;
import com.vrevium.hris.org.dto.WorkLocationResponse;
import com.vrevium.hris.org.service.BranchService;
import com.vrevium.hris.org.service.DepartmentService;
import com.vrevium.hris.org.service.DesignationService;
import com.vrevium.hris.org.service.OrganizationProfileService;
import com.vrevium.hris.org.service.TeamMemberService;
import com.vrevium.hris.org.service.TeamService;
import com.vrevium.hris.org.service.WorkLocationService;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.shift.dto.ShiftAssignmentRequest;
import com.vrevium.hris.shift.dto.ShiftRequest;
import com.vrevium.hris.shift.dto.ShiftResponse;
import com.vrevium.hris.shift.repository.ShiftAssignmentRepository;
import com.vrevium.hris.shift.service.ShiftAssignmentService;
import com.vrevium.hris.shift.service.ShiftService;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.entity.Tenant;
import com.vrevium.hris.tenant.entity.TenantUser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * Idempotently completes the {@code vrevium-demo} tenant with the baseline
 * organization data described in the demo runbook: timezone, branch, work
 * location, departments, designations, a team led by the demo administrator,
 * a 09:00-18:00 shift assigned to that administrator, leave balances and one
 * pending two-day casual leave request.
 *
 * <p>Every step first looks for the existing record and only creates what is
 * missing, so restarts and partial provisioning runs converge without
 * duplicates. The services are invoked as the demo administrator so audit
 * rows, history rows and validation behave exactly as they do through the
 * HTTP API.</p>
 */
@Component
@Profile("!prod")
public class DemoTenantBaselineProvisioner {

    static final String BRANCH_CODE = "PUNE-HQ";
    static final String BRANCH_NAME = "Pune HQ";
    static final String WORK_LOCATION_CODE = "PUNE-F1";
    static final String WORK_LOCATION_NAME = "Pune Office Floor 1";
    static final String TEAM_CODE = "ENG-CORE";
    static final String TEAM_NAME = "Engineering Core";
    static final String SHIFT_CODE = "GEN";
    static final String SHIFT_NAME = "General Shift";

    private static final String ENGINEERING = "ENG";
    private static final String SOFTWARE_ENGINEER = "SWE";
    private static final String CASUAL = "CASUAL";
    private static final String DEMO_LEAVE_REASON =
            "Demo baseline: two-day casual leave request";

    private static final List<MasterCode> DEPARTMENTS = List.of(
            new MasterCode("ENG", "Engineering"),
            new MasterCode("HR", "Human Resources"),
            new MasterCode("SALES", "Sales"),
            new MasterCode("MKT", "Marketing"));
    private static final List<MasterCode> DESIGNATIONS = List.of(
            new MasterCode("SWE", "Software Engineer"),
            new MasterCode("HRM", "HR Manager"),
            new MasterCode("SALES-EXEC", "Sales Executive"),
            new MasterCode("MKT-SPEC", "Marketing Specialist"));

    private static final Logger log = LoggerFactory.getLogger(DemoTenantBaselineProvisioner.class);

    private final OrganizationProfileService organizationProfileService;
    private final BranchService branchService;
    private final WorkLocationService workLocationService;
    private final DepartmentService departmentService;
    private final DesignationService designationService;
    private final TeamService teamService;
    private final TeamMemberService teamMemberService;
    private final ShiftService shiftService;
    private final ShiftAssignmentService shiftAssignmentService;
    private final ShiftAssignmentRepository shiftAssignmentRepository;
    private final EmployeeService employeeService;
    private final LeaveBalanceService leaveBalanceService;
    private final LeaveTypeRepository leaveTypeRepository;
    private final LeaveRequestRepository leaveRequestRepository;
    private final LeaveRequestService leaveRequestService;
    private final TenantAwareTransactionCallback transactionCallback;

    public DemoTenantBaselineProvisioner(
            OrganizationProfileService organizationProfileService,
            BranchService branchService,
            WorkLocationService workLocationService,
            DepartmentService departmentService,
            DesignationService designationService,
            TeamService teamService,
            TeamMemberService teamMemberService,
            ShiftService shiftService,
            ShiftAssignmentService shiftAssignmentService,
            ShiftAssignmentRepository shiftAssignmentRepository,
            EmployeeService employeeService,
            LeaveBalanceService leaveBalanceService,
            LeaveTypeRepository leaveTypeRepository,
            LeaveRequestRepository leaveRequestRepository,
            LeaveRequestService leaveRequestService,
            TenantAwareTransactionCallback transactionCallback) {
        this.organizationProfileService = organizationProfileService;
        this.branchService = branchService;
        this.workLocationService = workLocationService;
        this.departmentService = departmentService;
        this.designationService = designationService;
        this.teamService = teamService;
        this.teamMemberService = teamMemberService;
        this.shiftService = shiftService;
        this.shiftAssignmentService = shiftAssignmentService;
        this.shiftAssignmentRepository = shiftAssignmentRepository;
        this.employeeService = employeeService;
        this.leaveBalanceService = leaveBalanceService;
        this.leaveTypeRepository = leaveTypeRepository;
        this.leaveRequestRepository = leaveRequestRepository;
        this.leaveRequestService = leaveRequestService;
        this.transactionCallback = transactionCallback;
    }

    public void provision(Tenant tenant, TenantUser adminUser, Employee adminEmployee) {
        AuthenticatedUser principal = new AuthenticatedUser(
                adminUser.getTenantUserId(),
                tenant.getTenantId(),
                DemoTenantSeeder.DEMO_ADMIN_EMAIL,
                List.of("TENANT_ADMIN"),
                List.of());

        runAs(principal, () -> {
            ensureTimezone(principal);
            UUID branchId = ensureBranch(principal);
            UUID workLocationId = ensureWorkLocation(principal, branchId);
            Map<String, UUID> departments = ensureDepartments(principal);
            Map<String, UUID> designations = ensureDesignations(principal);
            ensureAdminProfile(principal, adminEmployee, departments, designations, workLocationId);
            UUID teamId = ensureTeam(principal, departments.get(ENGINEERING),
                    adminEmployee.getEmployeeId());
            ensureTeamLead(principal, teamId, adminEmployee.getEmployeeId());
            UUID shiftId = ensureShift(principal, workLocationId, departments.get(ENGINEERING));
            ensureShiftAssignment(tenant.getTenantId(), principal, adminEmployee.getEmployeeId(),
                    shiftId);
            ensureLeaveBalances(principal);
            ensureDemoLeaveRequest(tenant.getTenantId(), principal,
                    adminEmployee.getEmployeeId());
            return null;
        });

        log.info("Demo baseline is ready for tenant {} (branch={}, location={}, shift={})",
                tenant.getTenantId(), BRANCH_CODE, WORK_LOCATION_CODE, SHIFT_CODE);
    }

    private void ensureTimezone(AuthenticatedUser principal) {
        OrganizationProfileResponse profile = organizationProfileService.get(principal);
        if (DemoTenantSeeder.DEMO_TIMEZONE.equals(profile.timezone())) {
            return;
        }
        organizationProfileService.update(new OrganizationProfileUpdateRequest(
                profile.legalName(),
                profile.logoUrl(),
                profile.website(),
                profile.businessEmail(),
                profile.contactNumber(),
                profile.addressLine1(),
                profile.addressLine2(),
                profile.city(),
                profile.state(),
                profile.pinCode(),
                profile.country() == null ? "IN" : profile.country(),
                profile.currency(),
                DemoTenantSeeder.DEMO_TIMEZONE,
                profile.dateFormat(),
                (int) profile.weekStart(),
                (int) profile.financialYearStartMonth(),
                (int) profile.defaultWorkingDays(),
                profile.employeeCodePrefix()), principal);
        log.info("Demo baseline: organization timezone set to {}", DemoTenantSeeder.DEMO_TIMEZONE);
    }

    private UUID ensureBranch(AuthenticatedUser principal) {
        return branchService.list(principal, null, PageRequest.of(0, 1000)).content().stream()
                .filter(branch -> BRANCH_CODE.equalsIgnoreCase(branch.branchCode()))
                .map(BranchResponse::branchId)
                .findFirst()
                .orElseGet(() -> {
                    BranchResponse created = branchService.create(new BranchRequest(
                            BRANCH_CODE,
                            BRANCH_NAME,
                            "Pune HQ Campus",
                            null,
                            "Pune",
                            "Maharashtra",
                            "411001",
                            "IN",
                            DemoTenantSeeder.DEMO_TIMEZONE,
                            null,
                            null,
                            null), principal);
                    log.info("Demo baseline: created branch {}", BRANCH_CODE);
                    return created.branchId();
                });
    }

    private UUID ensureWorkLocation(AuthenticatedUser principal, UUID branchId) {
        return workLocationService
                .list(principal, null, branchId, PageRequest.of(0, 1000))
                .content().stream()
                .filter(location -> WORK_LOCATION_CODE.equalsIgnoreCase(location.workLocationCode()))
                .map(WorkLocationResponse::workLocationId)
                .findFirst()
                .orElseGet(() -> {
                    WorkLocationResponse created = workLocationService.create(
                            new WorkLocationRequest(
                                    branchId,
                                    WORK_LOCATION_CODE,
                                    WORK_LOCATION_NAME,
                                    "Pune HQ Campus, Floor 1",
                                    null,
                                    "Pune",
                                    "Maharashtra",
                                    "411001",
                                    null,
                                    null,
                                    null), principal);
                    log.info("Demo baseline: created work location {}", WORK_LOCATION_CODE);
                    return created.workLocationId();
                });
    }

    private Map<String, UUID> ensureDepartments(AuthenticatedUser principal) {
        Map<String, UUID> ids = new HashMap<>();
        for (MasterCode spec : DEPARTMENTS) {
            UUID id = departmentService
                    .list(principal, null, PageRequest.of(0, 1000)).content().stream()
                    .filter(department -> spec.code().equalsIgnoreCase(department.departmentCode()))
                    .map(DepartmentResponse::departmentId)
                    .findFirst()
                    .orElseGet(() -> {
                        DepartmentResponse created = departmentService.create(
                                new DepartmentRequest(spec.code(), spec.name(),
                                        null, "Demo " + spec.name() + " department"),
                                principal);
                        log.info("Demo baseline: created department {}", spec.name());
                        return created.departmentId();
                    });
            ids.put(spec.code(), id);
        }
        return ids;
    }

    private Map<String, UUID> ensureDesignations(AuthenticatedUser principal) {
        Map<String, UUID> ids = new HashMap<>();
        for (MasterCode spec : DESIGNATIONS) {
            UUID id = designationService
                    .list(principal, null, PageRequest.of(0, 1000)).content().stream()
                    .filter(designation -> spec.code().equalsIgnoreCase(designation.designationCode()))
                    .map(DesignationResponse::designationId)
                    .findFirst()
                    .orElseGet(() -> {
                        DesignationResponse created = designationService.create(
                                new DesignationRequest(spec.code(), spec.name(),
                                        "Demo " + spec.name() + " designation"),
                                principal);
                        log.info("Demo baseline: created designation {}", spec.name());
                        return created.designationId();
                    });
            ids.put(spec.code(), id);
        }
        return ids;
    }

    private void ensureAdminProfile(
            AuthenticatedUser principal,
            Employee employee,
            Map<String, UUID> departments,
            Map<String, UUID> designations,
            UUID workLocationId) {
        UUID engineeringId = departments.get(ENGINEERING);
        UUID softwareEngineerId = designations.get(SOFTWARE_ENGINEER);
        boolean contactMissing = isBlank(employee.getContactNumber());
        boolean departmentMissing = employee.getDepartmentId() == null;
        boolean designationMissing = employee.getDesignationId() == null;
        boolean locationMissing = employee.getWorkLocationId() == null;
        if (!contactMissing && !departmentMissing && !designationMissing && !locationMissing) {
            return;
        }

        employeeService.update(employee.getEmployeeId(), new EmployeeRequest(
                employee.getEmployeeCode(),
                employee.getFirstName(),
                employee.getMiddleName(),
                employee.getLastName(),
                employee.getDateOfBirth(),
                employee.getGender(),
                employee.getGenderId(),
                employee.getMaritalStatusId(),
                employee.getPersonalEmail(),
                employee.getOfficialEmail(),
                contactMissing ? DemoTenantSeeder.DEMO_CONTACT_NUMBER : employee.getContactNumber(),
                employee.getDateOfJoining(),
                departmentMissing ? engineeringId : employee.getDepartmentId(),
                designationMissing ? softwareEngineerId : employee.getDesignationId(),
                employee.getReportingManagerId(),
                employee.getEmploymentTypeId(),
                locationMissing ? workLocationId : employee.getWorkLocationId(),
                employee.getQualification(),
                employee.getWorkExperienceYears(),
                employee.getProfilePhotoUrl()), principal);
        log.info("Demo baseline: completed administrator employee profile for {}",
                employee.getEmployeeCode());
    }

    private UUID ensureTeam(AuthenticatedUser principal, UUID departmentId, UUID leadEmployeeId) {
        return teamService.list(principal, null, null, PageRequest.of(0, 1000))
                .content().stream()
                .filter(team -> TEAM_CODE.equalsIgnoreCase(team.teamCode()))
                .map(TeamResponse::teamId)
                .findFirst()
                .orElseGet(() -> {
                    TeamResponse created = teamService.create(new TeamRequest(
                            TEAM_CODE,
                            TEAM_NAME,
                            null,
                            null,
                            departmentId,
                            leadEmployeeId,
                            "Demo engineering core team"), principal);
                    log.info("Demo baseline: created team {}", TEAM_NAME);
                    return created.teamId();
                });
    }

    private void ensureTeamLead(AuthenticatedUser principal, UUID teamId, UUID employeeId) {
        List<TeamMemberResponse> members = teamMemberService.list(teamId, principal);
        boolean leadPresent = members.stream()
                .anyMatch(member -> employeeId.equals(member.employeeId())
                        && member.effectiveTo() == null
                        && "LEAD".equalsIgnoreCase(member.role()));
        if (leadPresent) {
            return;
        }
        boolean anyOpenMembership = members.stream()
                .anyMatch(member -> employeeId.equals(member.employeeId())
                        && member.effectiveTo() == null);
        if (anyOpenMembership) {
            log.warn("Demo baseline: administrator already has a non-LEAD membership in team {}",
                    TEAM_CODE);
            return;
        }
        teamMemberService.add(teamId, new TeamMemberRequest(
                employeeId, "LEAD", LocalDate.now(), null), principal);
        log.info("Demo baseline: added administrator as LEAD of team {}", TEAM_NAME);
    }

    private UUID ensureShift(
            AuthenticatedUser principal, UUID workLocationId, UUID departmentId) {
        return shiftService.list(principal, null, null, null, PageRequest.of(0, 1000))
                .content().stream()
                .filter(shift -> SHIFT_CODE.equalsIgnoreCase(shift.shiftCode()))
                .map(ShiftResponse::shiftId)
                .findFirst()
                .orElseGet(() -> {
                    ShiftResponse created = shiftService.create(new ShiftRequest(
                            SHIFT_CODE,
                            SHIFT_NAME,
                            LocalTime.of(9, 0),
                            LocalTime.of(18, 0),
                            60,
                            10,
                            List.of(1, 2, 3, 4, 5),
                            workLocationId,
                            departmentId,
                            "Demo general shift 09:00-18:00",
                            true), principal);
                    log.info("Demo baseline: created shift {}", SHIFT_NAME);
                    return created.shiftId();
                });
    }

    private void ensureShiftAssignment(
            UUID tenantId,
            AuthenticatedUser principal,
            UUID employeeId,
            UUID shiftId) {
        boolean hasCurrent = transactionCallback.executeInTenant(tenantId,
                () -> shiftAssignmentRepository.findCurrent(employeeId, LocalDate.now())
                        .isPresent());
        if (hasCurrent) {
            return;
        }
        shiftAssignmentService.assign(employeeId, new ShiftAssignmentRequest(
                shiftId,
                LocalDate.now(),
                null,
                "Demo baseline shift assignment"), principal);
        log.info("Demo baseline: assigned {} to administrator", SHIFT_NAME);
    }

    private void ensureLeaveBalances(AuthenticatedUser principal) {
        int year = LocalDate.now().getYear();
        LeaveBalanceInitializeResponse result = leaveBalanceService.initialize(year, principal);
        if (result.created() > 0) {
            log.info("Demo baseline: initialized {} leave balances for {}", result.created(), year);
        }
    }

    private void ensureDemoLeaveRequest(
            UUID tenantId, AuthenticatedUser principal, UUID employeeId) {
        boolean hasAnyRequest = transactionCallback.executeInTenant(tenantId,
                () -> !leaveRequestRepository.findForEmployee(employeeId).isEmpty());
        if (hasAnyRequest) {
            return;
        }
        LeaveType casual = transactionCallback.executeInTenant(tenantId,
                () -> leaveTypeRepository.findActiveByCode(CASUAL).orElse(null));
        if (casual == null) {
            log.warn("Demo baseline: leave type {} is missing; no sample leave request created",
                    CASUAL);
            return;
        }

        LocalDate start = LocalDate.now().with(TemporalAdjusters.next(DayOfWeek.MONDAY));
        LocalDate end = start.plusDays(1);
        if (start.getYear() != LocalDate.now().getYear()) {
            LeaveBalanceInitializeResponse result =
                    leaveBalanceService.initialize(start.getYear(), principal);
            if (result.created() > 0) {
                log.info("Demo baseline: initialized {} leave balances for {}",
                        result.created(), start.getYear());
            }
        }

        try {
            leaveRequestService.apply(new LeaveApplyRequest(
                    casual.getLeaveTypeId(),
                    start,
                    end,
                    false,
                    null,
                    DEMO_LEAVE_REASON), principal);
            log.info("Demo baseline: applied sample casual leave {} to {}", start, end);
        } catch (BusinessException exception) {
            log.warn("Demo baseline: sample leave request was not created ({}): {}",
                    exception.getCode(), exception.getMessage());
        }
    }

    private void runAs(AuthenticatedUser principal, Runnable action) {
        runAs(principal, () -> {
            action.run();
            return null;
        });
    }

    private <T> T runAs(AuthenticatedUser principal, Supplier<T> action) {
        Authentication previous = SecurityContextHolder.getContext().getAuthentication();
        UsernamePasswordAuthenticationToken authentication =
                UsernamePasswordAuthenticationToken.authenticated(
                        principal,
                        null,
                        List.of(new SimpleGrantedAuthority("ROLE_TENANT_ADMIN")));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        try {
            return action.get();
        } finally {
            if (previous == null) {
                SecurityContextHolder.clearContext();
            } else {
                SecurityContextHolder.getContext().setAuthentication(previous);
            }
        }
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private record MasterCode(String code, String name) {
    }
}


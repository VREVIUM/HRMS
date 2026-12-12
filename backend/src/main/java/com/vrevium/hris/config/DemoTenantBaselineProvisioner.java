package com.vrevium.hris.config;

import com.vrevium.hris.emp.dto.EmployeeRequest;
import com.vrevium.hris.emp.dto.EmployeeSummaryResponse;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.repository.EmployeeRepository;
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
import com.vrevium.hris.org.dto.EmploymentTypeRequest;
import com.vrevium.hris.org.dto.EmploymentTypeResponse;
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
import com.vrevium.hris.org.service.EmploymentTypeService;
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
import com.vrevium.hris.tenant.repository.TenantUserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import jakarta.persistence.EntityManager;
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
 * Idempotently completes the {@code vrevium-demo} tenant with a realistic
 * 25-employee corporate setup: timezone, branch, work location, departments,
 * designations, employment types, all 25 employees with proper hierarchy and
 * roles, shift assignments, and leave balances.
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

    private static final String EXEC = "EXEC";
    private static final String HR = "HR";
    private static final String ENGINEERING = "ENG";
    private static final String SALES = "SALES";
    private static final String MKT = "MKT";

    private static final String CEO = "CEO";
    private static final String HRM = "HRM";
    private static final String HRE = "HRE";
    private static final String ENGM = "ENGM";
    private static final String SWE = "SWE";
    private static final String QAE = "QAE";
    private static final String SM = "SM";
    private static final String SE = "SE";
    private static final String MM = "MM";
    private static final String MS = "MS";

    private static final String FULL_TIME = "FULL_TIME";

    private static final String DEMO_PASSWORD = "Forbidden@321!";
    private static final String DEMO_LEAVE_REASON =
            "Demo baseline: two-day casual leave request";

    private static final List<MasterCode> DEPARTMENTS = List.of(
            new MasterCode(EXEC, "Executive"),
            new MasterCode(HR, "Human Resources"),
            new MasterCode(ENGINEERING, "Engineering"),
            new MasterCode(SALES, "Sales"),
            new MasterCode(MKT, "Marketing"));
    private static final List<MasterCode> DESIGNATIONS = List.of(
            new MasterCode(CEO, "Chief Executive Officer"),
            new MasterCode(HRM, "HR Manager"),
            new MasterCode(HRE, "HR Executive"),
            new MasterCode(ENGM, "Engineering Manager"),
            new MasterCode(SWE, "Software Engineer"),
            new MasterCode(QAE, "QA Engineer"),
            new MasterCode(SM, "Sales Manager"),
            new MasterCode(SE, "Sales Executive"),
            new MasterCode(MM, "Marketing Manager"),
            new MasterCode(MS, "Marketing Specialist"));

    private static final Logger log = LoggerFactory.getLogger(DemoTenantBaselineProvisioner.class);

    private final OrganizationProfileService organizationProfileService;
    private final BranchService branchService;
    private final WorkLocationService workLocationService;
    private final DepartmentService departmentService;
    private final DesignationService designationService;
    private final EmploymentTypeService employmentTypeService;
    private final TeamService teamService;
    private final TeamMemberService teamMemberService;
    private final ShiftService shiftService;
    private final ShiftAssignmentService shiftAssignmentService;
    private final ShiftAssignmentRepository shiftAssignmentRepository;
    private final EmployeeService employeeService;
    private final EmployeeRepository employeeRepository;
    private final LeaveBalanceService leaveBalanceService;
    private final LeaveTypeRepository leaveTypeRepository;
    private final LeaveRequestRepository leaveRequestRepository;
    private final LeaveRequestService leaveRequestService;
    private final TenantAwareTransactionCallback transactionCallback;
    private final TenantUserRepository tenantUserRepository;
    private final PasswordEncoder passwordEncoder;
    private final EntityManager entityManager;

    public DemoTenantBaselineProvisioner(
            OrganizationProfileService organizationProfileService,
            BranchService branchService,
            WorkLocationService workLocationService,
            DepartmentService departmentService,
            DesignationService designationService,
            EmploymentTypeService employmentTypeService,
            TeamService teamService,
            TeamMemberService teamMemberService,
            ShiftService shiftService,
            ShiftAssignmentService shiftAssignmentService,
            ShiftAssignmentRepository shiftAssignmentRepository,
            EmployeeService employeeService,
            EmployeeRepository employeeRepository,
            LeaveBalanceService leaveBalanceService,
            LeaveTypeRepository leaveTypeRepository,
            LeaveRequestRepository leaveRequestRepository,
            LeaveRequestService leaveRequestService,
            TenantAwareTransactionCallback transactionCallback,
            TenantUserRepository tenantUserRepository,
            PasswordEncoder passwordEncoder,
            EntityManager entityManager) {
        this.organizationProfileService = organizationProfileService;
        this.branchService = branchService;
        this.workLocationService = workLocationService;
        this.departmentService = departmentService;
        this.designationService = designationService;
        this.employmentTypeService = employmentTypeService;
        this.teamService = teamService;
        this.teamMemberService = teamMemberService;
        this.shiftService = shiftService;
        this.shiftAssignmentService = shiftAssignmentService;
        this.shiftAssignmentRepository = shiftAssignmentRepository;
        this.employeeService = employeeService;
        this.employeeRepository = employeeRepository;
        this.leaveBalanceService = leaveBalanceService;
        this.leaveTypeRepository = leaveTypeRepository;
        this.leaveRequestRepository = leaveRequestRepository;
        this.leaveRequestService = leaveRequestService;
        this.transactionCallback = transactionCallback;
        this.tenantUserRepository = tenantUserRepository;
        this.passwordEncoder = passwordEncoder;
        this.entityManager = entityManager;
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
            UUID employmentTypeId = ensureEmploymentType(principal);
            ensureAdminProfile(principal, adminEmployee, departments, designations, workLocationId, employmentTypeId);
            Map<String, UUID> employees = ensureEmployees(principal, adminEmployee, departments, designations, employmentTypeId, workLocationId);
            ensureTenantUsersAndRoles(tenant.getTenantId(), principal, employees, departments, designations);
            ensureTeams(principal, departments, employees);
            UUID shiftId = ensureShift(principal, workLocationId);
            ensureShiftAssignments(tenant.getTenantId(), principal, employees, shiftId);
            ensureLeaveBalancesForAll(principal, employees);
            ensureDemoLeaveRequests(tenant.getTenantId(), principal, employees);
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

    private UUID ensureEmploymentType(AuthenticatedUser principal) {
        // Check if FULL_TIME already exists
        return employmentTypeService.list(principal, null, PageRequest.of(0, 1000)).content().stream()
                .filter(et -> FULL_TIME.equalsIgnoreCase(et.employmentTypeCode()))
                .map(EmploymentTypeResponse::employmentTypeId)
                .findFirst()
                .orElseGet(() -> {
                    EmploymentTypeResponse created = employmentTypeService.create(
                            new EmploymentTypeRequest(FULL_TIME, "Full Time",
                                    "Full-time permanent employment"),
                            principal);
                    log.info("Demo baseline: created employment type {}", FULL_TIME);
                    return created.employmentTypeId();
                });
    }

    private void ensureAdminProfile(
            AuthenticatedUser principal,
            Employee employee,
            Map<String, UUID> departments,
            Map<String, UUID> designations,
            UUID workLocationId,
            UUID employmentTypeId) {
        // Update the CEO (admin employee) to have proper CEO profile
        UUID execDeptId = departments.get(EXEC);
        UUID ceoDesigId = designations.get(CEO);

        boolean needsUpdate = !ceoDesigId.equals(employee.getDesignationId())
                || !execDeptId.equals(employee.getDepartmentId())
                || !workLocationId.equals(employee.getWorkLocationId())
                || employmentTypeId != null && !employmentTypeId.equals(employee.getEmploymentTypeId());

        if (!needsUpdate) {
            return;
        }

        employeeService.update(employee.getEmployeeId(), new EmployeeRequest(
                employee.getEmployeeCode(), // VRE-0001
                "Asha",
                null,
                "Rao",
                employee.getDateOfBirth(),
                employee.getGender(),
                employee.getGenderId(),
                employee.getMaritalStatusId(),
                employee.getPersonalEmail(),
                employee.getOfficialEmail(), // asha.rao@vrevium.org
                employee.getContactNumber(),
                employee.getDateOfJoining(),
                execDeptId,
                ceoDesigId,
                null, // CEO has no reporting manager
                employmentTypeId,
                workLocationId,
                employee.getQualification(),
                employee.getWorkExperienceYears(),
                employee.getProfilePhotoUrl()), principal);
        log.info("Demo baseline: updated CEO profile for {}", employee.getEmployeeCode());
    }

    private Map<String, UUID> ensureEmployees(
            AuthenticatedUser principal,
            Employee adminEmployee,
            Map<String, UUID> departments,
            Map<String, UUID> designations,
            UUID employmentTypeId,
            UUID workLocationId) {

        Map<String, UUID> employeeIds = new HashMap<>();
        LocalDate joiningDate = LocalDate.now().minusDays(30); // Joined 30 days ago

        // Define all 25 employees with their properties
        List<EmployeeSpec> specs = List.of(
                // Executive (1)
                new EmployeeSpec("VRE-0001", "Asha", null, "Rao", "asha.rao@vrevium.org", "+91 99999 99999",
                        departments.get(EXEC), designations.get(CEO), null, joiningDate),

                // Human Resources (3)
                new EmployeeSpec("VRE-0002", "Priya", null, "Sharma", "priya.sharma@vrevium.org", "+91 98888 11111",
                        departments.get(HR), designations.get(HRM), "VRE-0001", joiningDate.plusDays(1)),
                new EmployeeSpec("VRE-0003", "Rahul", null, "Verma", "rahul.verma@vrevium.org", "+91 98888 22222",
                        departments.get(HR), designations.get(HRE), "VRE-0002", joiningDate.plusDays(2)),
                new EmployeeSpec("VRE-0004", "Neha", null, "Gupta", "neha.gupta@vrevium.org", "+91 98888 33333",
                        departments.get(HR), designations.get(HRE), "VRE-0002", joiningDate.plusDays(3)),

                // Engineering (9)
                new EmployeeSpec("VRE-0005", "Rohan", null, "Desai", "rohan.desai@vrevium.org", "+91 97777 11111",
                        departments.get(ENGINEERING), designations.get(ENGM), "VRE-0001", joiningDate.plusDays(4)),
                new EmployeeSpec("VRE-0006", "Arjun", null, "Mehta", "arjun.mehta@vrevium.org", "+91 97777 22222",
                        departments.get(ENGINEERING), designations.get(SWE), "VRE-0005", joiningDate.plusDays(5)),
                new EmployeeSpec("VRE-0007", "Kavya", null, "Nair", "kavya.nair@vrevium.org", "+91 97777 33333",
                        departments.get(ENGINEERING), designations.get(SWE), "VRE-0005", joiningDate.plusDays(6)),
                new EmployeeSpec("VRE-0008", "Siddharth", null, "Iyer", "siddharth.iyer@vrevium.org", "+91 97777 44444",
                        departments.get(ENGINEERING), designations.get(SWE), "VRE-0005", joiningDate.plusDays(7)),
                new EmployeeSpec("VRE-0009", "Ananya", null, "Reddy", "ananya.reddy@vrevium.org", "+91 97777 55555",
                        departments.get(ENGINEERING), designations.get(SWE), "VRE-0005", joiningDate.plusDays(8)),
                new EmployeeSpec("VRE-0010", "Vikram", null, "Patel", "vikram.patel@vrevium.org", "+91 97777 66666",
                        departments.get(ENGINEERING), designations.get(SWE), "VRE-0005", joiningDate.plusDays(9)),
                new EmployeeSpec("VRE-0011", "Meera", null, "Krishnan", "meera.krishnan@vrevium.org", "+91 97777 77777",
                        departments.get(ENGINEERING), designations.get(SWE), "VRE-0005", joiningDate.plusDays(10)),
                new EmployeeSpec("VRE-0012", "Rohit", null, "Agarwal", "rohit.agarwal@vrevium.org", "+91 97777 88888",
                        departments.get(ENGINEERING), designations.get(QAE), "VRE-0005", joiningDate.plusDays(11)),
                new EmployeeSpec("VRE-0013", "Pooja", null, "Singh", "pooja.singh@vrevium.org", "+91 97777 99999",
                        departments.get(ENGINEERING), designations.get(QAE), "VRE-0005", joiningDate.plusDays(12)),

                // Sales (6)
                new EmployeeSpec("VRE-0014", "Vikram", null, "Singh", "vikram.singh@vrevium.org", "+91 96666 11111",
                        departments.get(SALES), designations.get(SM), "VRE-0001", joiningDate.plusDays(13)),
                new EmployeeSpec("VRE-0015", "Aditi", null, "Shah", "aditi.shah@vrevium.org", "+91 96666 22222",
                        departments.get(SALES), designations.get(SE), "VRE-0014", joiningDate.plusDays(14)),
                new EmployeeSpec("VRE-0016", "Karan", null, "Malhotra", "karan.malhotra@vrevium.org", "+91 96666 33333",
                        departments.get(SALES), designations.get(SE), "VRE-0014", joiningDate.plusDays(15)),
                new EmployeeSpec("VRE-0017", "Sneha", null, "Kapoor", "sneha.kapoor@vrevium.org", "+91 96666 44444",
                        departments.get(SALES), designations.get(SE), "VRE-0014", joiningDate.plusDays(16)),
                new EmployeeSpec("VRE-0018", "Rajesh", null, "Joshi", "rajesh.joshi@vrevium.org", "+91 96666 55555",
                        departments.get(SALES), designations.get(SE), "VRE-0014", joiningDate.plusDays(17)),
                new EmployeeSpec("VRE-0019", "Deepika", null, "Rao", "deepika.rao@vrevium.org", "+91 96666 66666",
                        departments.get(SALES), designations.get(SE), "VRE-0014", joiningDate.plusDays(18)),

                // Marketing (6)
                new EmployeeSpec("VRE-0020", "Sneha", null, "Patel", "sneha.patel@vrevium.org", "+91 95555 11111",
                        departments.get(MKT), designations.get(MM), "VRE-0001", joiningDate.plusDays(19)),
                new EmployeeSpec("VRE-0021", "Amit", null, "Chopra", "amit.chopra@vrevium.org", "+91 95555 22222",
                        departments.get(MKT), designations.get(MS), "VRE-0020", joiningDate.plusDays(20)),
                new EmployeeSpec("VRE-0022", "Riya", null, "Bansal", "riya.bansal@vrevium.org", "+91 95555 33333",
                        departments.get(MKT), designations.get(MS), "VRE-0020", joiningDate.plusDays(21)),
                new EmployeeSpec("VRE-0023", "Manish", null, "Verma", "manish.verma@vrevium.org", "+91 95555 44444",
                        departments.get(MKT), designations.get(MS), "VRE-0020", joiningDate.plusDays(22)),
                new EmployeeSpec("VRE-0024", "Priyanka", null, "Desai", "priyanka.desai@vrevium.org", "+91 95555 55555",
                        departments.get(MKT), designations.get(MS), "VRE-0020", joiningDate.plusDays(23)),
                new EmployeeSpec("VRE-0025", "Akash", null, "Gupta", "akash.gupta@vrevium.org", "+91 95555 66666",
                        departments.get(MKT), designations.get(MS), "VRE-0020", joiningDate.plusDays(24))
        );

        // Build a map of employee code -> employee ID for manager references
        Map<String, UUID> codeToId = new HashMap<>();
        codeToId.put("VRE-0001", adminEmployee.getEmployeeId()); // CEO already exists

        for (EmployeeSpec spec : specs) {
            String code = spec.employeeCode();
            if (code.equals("VRE-0001")) {
                employeeIds.put(code, adminEmployee.getEmployeeId());
                continue;
            }

            UUID managerId = codeToId.get(spec.reportingManagerCode());
            if (managerId == null) {
                log.warn("Demo baseline: manager {} not found for employee {}", spec.reportingManagerCode(), code);
                continue;
            }

            UUID employeeId = createOrGetEmployee(principal, spec, managerId, employmentTypeId, workLocationId);
            employeeIds.put(code, employeeId);
            codeToId.put(code, employeeId);
        }

        return employeeIds;
    }

    private UUID createOrGetEmployee(
            AuthenticatedUser principal,
            EmployeeSpec spec,
            UUID managerId,
            UUID employmentTypeId,
            UUID workLocationId) {

        UUID tenantId = principal.tenantId();

        // First check if employee already exists (outside transaction to avoid rollback issues)
        var existingPage = employeeService.list(principal, spec.employeeCode(), null, null, null, null, null, PageRequest.of(0, 1));
        if (!existingPage.content().isEmpty()) {
            return existingPage.content().get(0).employeeId();
        }

        // Employee doesn't exist, create it within a transaction
        return transactionCallback.executeInTenant(tenantId, () -> {
            EmployeeRequest request = new EmployeeRequest(
                    spec.employeeCode(),
                    spec.firstName(),
                    spec.middleName(),
                    spec.lastName(),
                    LocalDate.of(1990, 1, 1), // Default DOB
                    "FEMALE", // Default gender
                    null, // genderId
                    null, // maritalStatusId
                    null, // personalEmail
                    spec.email(),
                    spec.contactNumber(),
                    spec.dateOfJoining(),
                    spec.departmentId(),
                    spec.designationId(),
                    managerId,
                    employmentTypeId,
                    workLocationId,
                    "B.Tech / M.Tech", // Default qualification
                    java.math.BigDecimal.valueOf(3.0), // Default experience
                    null // profilePhotoUrl
            );
            return employeeService.create(request, principal).employeeId();
        });
    }

    private void ensureTenantUsersAndRoles(
            UUID tenantId,
            AuthenticatedUser principal,
            Map<String, UUID> employees,
            Map<String, UUID> departments,
            Map<String, UUID> designations) {

        // Role codes
        final String TENANT_ADMIN = "TENANT_ADMIN";
        final String HR_ADMIN = "HR_ADMIN";
        final String MANAGER = "MANAGER";
        final String EMPLOYEE = "EMPLOYEE";

        // Pre-fetch role IDs
        UUID tenantAdminRoleId = findRoleId(TENANT_ADMIN);
        UUID hrAdminRoleId = findRoleId(HR_ADMIN);
        UUID managerRoleId = findRoleId(MANAGER);
        UUID employeeRoleId = findRoleId(EMPLOYEE);

        // Define role assignments per employee code
        Map<String, String> roleAssignments = Map.ofEntries(
                Map.entry("VRE-0001", TENANT_ADMIN),   // CEO
                Map.entry("VRE-0002", HR_ADMIN),       // HR Manager
                Map.entry("VRE-0003", EMPLOYEE),       // HR Executive
                Map.entry("VRE-0004", EMPLOYEE),       // HR Executive
                Map.entry("VRE-0005", MANAGER),        // Engineering Manager
                Map.entry("VRE-0006", EMPLOYEE),       // SWE
                Map.entry("VRE-0007", EMPLOYEE),       // SWE
                Map.entry("VRE-0008", EMPLOYEE),       // SWE
                Map.entry("VRE-0009", EMPLOYEE),       // SWE
                Map.entry("VRE-0010", EMPLOYEE),       // SWE
                Map.entry("VRE-0011", EMPLOYEE),       // SWE
                Map.entry("VRE-0012", EMPLOYEE),       // QAE
                Map.entry("VRE-0013", EMPLOYEE),       // QAE
                Map.entry("VRE-0014", MANAGER),        // Sales Manager
                Map.entry("VRE-0015", EMPLOYEE),       // SE
                Map.entry("VRE-0016", EMPLOYEE),       // SE
                Map.entry("VRE-0017", EMPLOYEE),       // SE
                Map.entry("VRE-0018", EMPLOYEE),       // SE
                Map.entry("VRE-0019", EMPLOYEE),       // SE
                Map.entry("VRE-0020", MANAGER),        // Marketing Manager
                Map.entry("VRE-0021", EMPLOYEE),       // MS
                Map.entry("VRE-0022", EMPLOYEE),       // MS
                Map.entry("VRE-0023", EMPLOYEE),       // MS
                Map.entry("VRE-0024", EMPLOYEE),       // MS
                Map.entry("VRE-0025", EMPLOYEE)        // MS
        );

        transactionCallback.executeInTenant(tenantId, () -> {
            for (Map.Entry<String, UUID> entry : employees.entrySet()) {
                String empCode = entry.getKey();
                UUID employeeId = entry.getValue();

                // Get employee details
                Pageable pageable = PageRequest.of(0, 1);
                var page = employeeService.list(principal, empCode, null, null, null, null, null, pageable);
                EmployeeSummaryResponse employee = page.content().stream().findFirst().orElse(null);
                if (employee == null) {
                    log.warn("Demo baseline: employee {} not found for tenant user creation", empCode);
                    continue;
                }

                String email = employee.officialEmail();
                String roleCode = roleAssignments.get(empCode);

                // Check if tenant user already exists
                if (tenantUserRepository.existsByTenantIdAndEmailIgnoreCaseAndIsDeletedFalse(tenantId, email)) {
                    // User exists, ensure role assignment
                    TenantUser existingUser = tenantUserRepository
                            .findByTenantIdAndEmailIgnoreCaseAndIsDeletedFalse(tenantId, email)
                            .orElse(null);
                    if (existingUser != null) {
                        ensureRoleAssignment(tenantId, existingUser.getTenantUserId(), roleCode);
                    }
                    continue;
                }

                // Create tenant user
                TenantUser user = new TenantUser(
                        UUID.randomUUID(),
                        tenantId,
                        email,
                        passwordEncoder.encode(DEMO_PASSWORD),
                        employee.firstName() + " " + employee.lastName(),
                        TENANT_ADMIN.equals(roleCode), // isTenantAdmin flag
                        employeeId); // Use employeeId as actorId for creation

                tenantUserRepository.saveAndFlush(user);

                // Link employee to tenant user
                transactionCallback.executeInTenant(tenantId, () -> {
                    employeeRepository.findActiveById(employeeId)
                            .ifPresent(emp -> {
                                emp.linkTenantUser(user.getTenantUserId(), employeeId);
                                employeeRepository.saveAndFlush(emp);
                            });
                    return null;
                });

                // Assign role
                UUID roleId = switch (roleCode) {
                    case TENANT_ADMIN -> tenantAdminRoleId;
                    case HR_ADMIN -> hrAdminRoleId;
                    case MANAGER -> managerRoleId;
                    default -> employeeRoleId;
                };
                insertRoleAssignment(tenantId, user.getTenantUserId(), roleId, employeeId);

                log.info("Demo baseline: created tenant user {} with role {}", email, roleCode);
            }
            return null;
        });
    }

    private UUID findRoleId(String code) {
        Object result = entityManager
                .createNativeQuery("""
                        SELECT role_id
                        FROM vrmhr_iam.iam_roles
                        WHERE code = ?1 AND tenant_id IS NULL AND is_deleted = FALSE
                        """)
                .setParameter(1, code)
                .getSingleResult();
        return UUID.fromString(result.toString());
    }

    private void ensureRoleAssignment(UUID tenantId, UUID tenantUserId, String roleCode) {
        UUID roleId = findRoleId(roleCode);
        // Check if assignment already exists
        List<?> existing = entityManager
                .createNativeQuery("""
                        SELECT 1 FROM vrmhr_iam.iam_user_role_assignments
                        WHERE tenant_id = ?1 AND tenant_user_id = ?2 AND role_id = ?3 AND is_deleted = FALSE
                        """)
                .setParameter(1, tenantId)
                .setParameter(2, tenantUserId)
                .setParameter(3, roleId)
                .getResultList();
        if (existing.isEmpty()) {
            insertRoleAssignment(tenantId, tenantUserId, roleId, tenantUserId);
        }
    }

    private void insertRoleAssignment(UUID tenantId, UUID tenantUserId, UUID roleId, UUID actorId) {
        entityManager
                .createNativeQuery("""
                        INSERT INTO vrmhr_iam.iam_user_role_assignments
                            (user_role_assignment_id, tenant_id, tenant_user_id, role_id, created_by, updated_by)
                        VALUES (?1, ?2, ?3, ?4, ?5, ?5)
                        """)
                .setParameter(1, UUID.randomUUID())
                .setParameter(2, tenantId)
                .setParameter(3, tenantUserId)
                .setParameter(4, roleId)
                .setParameter(5, actorId)
                .executeUpdate();
    }

    private void ensureTeams(
            AuthenticatedUser principal,
            Map<String, UUID> departments,
            Map<String, UUID> employees) {

        // Create teams for each department
        Map<String, String> teamSpecs = Map.of(
                "EXEC-CORE", "Executive Leadership",
                "HR-CORE", "Human Resources Core",
                "ENG-CORE", "Engineering Core",
                "SALES-CORE", "Sales Core",
                "MKT-CORE", "Marketing Core"
        );

        for (Map.Entry<String, String> entry : teamSpecs.entrySet()) {
            String teamCode = entry.getKey();
            String teamName = entry.getValue();
            String deptCode = teamCode.split("-")[0];

            UUID departmentId = departments.get(deptCode);
            if (departmentId == null) continue;

            // Find lead for this team (manager of the department)
            String leadCode = switch (deptCode) {
                case "EXEC" -> "VRE-0001";
                case "HR" -> "VRE-0002";
                case "ENG" -> "VRE-0005";
                case "SALES" -> "VRE-0014";
                case "MKT" -> "VRE-0020";
                default -> null;
            };

            UUID leadEmployeeId = leadCode != null ? employees.get(leadCode) : null;

            teamService.list(principal, null, null, PageRequest.of(0, 1000)).content().stream()
                    .filter(team -> teamCode.equalsIgnoreCase(team.teamCode()))
                    .findFirst()
                    .orElseGet(() -> {
                        TeamResponse created = teamService.create(new TeamRequest(
                                teamCode,
                                teamName,
                                null,
                                null,
                                departmentId,
                                leadEmployeeId,
                                "Demo " + teamName + " team"), principal);
                        log.info("Demo baseline: created team {}", teamName);
                        return created;
                    });
        }

        // Add members to teams
        Map<String, List<String>> teamMembers = Map.of(
                "EXEC-CORE", List.of("VRE-0001"),
                "HR-CORE", List.of("VRE-0002", "VRE-0003", "VRE-0004"),
                "ENG-CORE", List.of("VRE-0005", "VRE-0006", "VRE-0007", "VRE-0008", "VRE-0009", "VRE-0010", "VRE-0011", "VRE-0012", "VRE-0013"),
                "SALES-CORE", List.of("VRE-0014", "VRE-0015", "VRE-0016", "VRE-0017", "VRE-0018", "VRE-0019"),
                "MKT-CORE", List.of("VRE-0020", "VRE-0021", "VRE-0022", "VRE-0023", "VRE-0024", "VRE-0025")
        );

        for (Map.Entry<String, List<String>> entry : teamMembers.entrySet()) {
            String teamCode = entry.getKey();
            List<String> memberCodes = entry.getValue();

            UUID teamId = teamService.list(principal, null, null, PageRequest.of(0, 1000)).content().stream()
                    .filter(team -> teamCode.equalsIgnoreCase(team.teamCode()))
                    .map(TeamResponse::teamId)
                    .findFirst()
                    .orElse(null);

            if (teamId == null) continue;

            for (String memberCode : memberCodes) {
                UUID employeeId = employees.get(memberCode);
                if (employeeId == null) continue;

                String role = memberCode.equals(switch (teamCode) {
                    case "EXEC-CORE" -> "VRE-0001";
                    case "HR-CORE" -> "VRE-0002";
                    case "ENG-CORE" -> "VRE-0005";
                    case "SALES-CORE" -> "VRE-0014";
                    case "MKT-CORE" -> "VRE-0020";
                    default -> "";
                }) ? "LEAD" : "MEMBER";

                List<TeamMemberResponse> members = teamMemberService.list(teamId, principal);
                boolean alreadyMember = members.stream()
                        .anyMatch(m -> employeeId.equals(m.employeeId()) && m.effectiveTo() == null);
                if (!alreadyMember) {
                    teamMemberService.add(teamId, new TeamMemberRequest(
                            employeeId, role, LocalDate.now(), null), principal);
                    log.info("Demo baseline: added {} as {} to team {}", memberCode, role, teamCode);
                }
            }
        }
    }

    private UUID ensureShift(
            AuthenticatedUser principal, UUID workLocationId) {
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
                            null, // No department restriction - applicable to all departments
                            "Demo general shift 09:00-18:00",
                            true), principal);
                    log.info("Demo baseline: created shift {}", SHIFT_NAME);
                    return created.shiftId();
                });
    }

    private void ensureShiftAssignments(
            UUID tenantId,
            AuthenticatedUser principal,
            Map<String, UUID> employees,
            UUID shiftId) {

        for (Map.Entry<String, UUID> entry : employees.entrySet()) {
            UUID employeeId = entry.getValue();
            boolean hasCurrent = transactionCallback.executeInTenant(tenantId,
                    () -> shiftAssignmentRepository.findCurrent(employeeId, LocalDate.now())
                            .isPresent());
            if (hasCurrent) {
                continue;
            }
            shiftAssignmentService.assign(employeeId, new ShiftAssignmentRequest(
                    shiftId,
                    LocalDate.now(),
                    null,
                    "Demo baseline shift assignment"), principal);
        }
        log.info("Demo baseline: assigned shift {} to {} employees", SHIFT_NAME, employees.size());
    }

    private void ensureLeaveBalancesForAll(
            AuthenticatedUser principal,
            Map<String, UUID> employees) {

        int year = LocalDate.now().getYear();
        // The initialize method creates balances for ALL employees in the tenant
        LeaveBalanceInitializeResponse result = leaveBalanceService.initialize(year, principal);
        if (result.created() > 0) {
            log.info("Demo baseline: initialized {} leave balances for {}", result.created(), year);
        }
    }

    private void ensureDemoLeaveRequests(
            UUID tenantId,
            AuthenticatedUser principal,
            Map<String, UUID> employees) {

        // Create a leave request for an employee (not the CEO) that the CEO can approve
        // Let's have an HR Executive apply for leave, which the HR Manager can approve
        UUID hrExecutiveId = employees.get("VRE-0003");
        if (hrExecutiveId == null) return;

        boolean hasAnyRequest = transactionCallback.executeInTenant(tenantId,
                () -> !leaveRequestRepository.findForEmployee(hrExecutiveId).isEmpty());
        if (hasAnyRequest) {
            return;
        }

        LeaveType casual = transactionCallback.executeInTenant(tenantId,
                () -> leaveTypeRepository.findActiveByCode("CASUAL").orElse(null));
        if (casual == null) {
            log.warn("Demo baseline: leave type CASUAL is missing; no sample leave request created");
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
            // We need to apply as the HR Executive, so create a principal for them
            UUID hrExecTenantUserId = transactionCallback.executeInTenant(tenantId, () -> {
                Pageable pageable = PageRequest.of(0, 1);
                var page = employeeService.list(principal, "VRE-0003", null, null, null, null, null, pageable);
                EmployeeSummaryResponse emp = page.content().stream().findFirst().orElse(null);
                if (emp == null) return null;
                // Get the full employee entity to access tenantUserId
                return employeeRepository.findActiveById(emp.employeeId())
                        .map(Employee::getTenantUserId)
                        .orElse(null);
            });

            if (hrExecTenantUserId != null) {
                AuthenticatedUser hrExecPrincipal = new AuthenticatedUser(
                        hrExecTenantUserId,
                        tenantId,
                        "rahul.verma@vrevium.org",
                        List.of("EMPLOYEE"),
                        List.of());

                runAs(hrExecPrincipal, () -> {
                    leaveRequestService.apply(new LeaveApplyRequest(
                            casual.getLeaveTypeId(),
                            start,
                            end,
                            false,
                            null,
                            DEMO_LEAVE_REASON), hrExecPrincipal);
                    return null;
                });
                log.info("Demo baseline: applied sample casual leave {} to {} for employee VRE-0003", start, end);
            }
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

    private record EmployeeSpec(
            String employeeCode,
            String firstName,
            String middleName,
            String lastName,
            String email,
            String contactNumber,
            UUID departmentId,
            UUID designationId,
            String reportingManagerCode,
            LocalDate dateOfJoining) {
    }
}
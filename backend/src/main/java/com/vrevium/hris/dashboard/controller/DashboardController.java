package com.vrevium.hris.dashboard.controller;

import com.vrevium.hris.security.PlatformRoles;
import com.vrevium.hris.dashboard.dto.AdminDashboardResponse;
import com.vrevium.hris.dashboard.dto.EmployeeDashboardResponse;
import com.vrevium.hris.dashboard.dto.ManagerDashboardResponse;
import com.vrevium.hris.dashboard.dto.PlatformDashboardResponse;
import com.vrevium.hris.dashboard.service.AdminDashboardService;
import com.vrevium.hris.dashboard.service.EmployeeDashboardService;
import com.vrevium.hris.dashboard.service.ManagerDashboardService;
import com.vrevium.hris.dashboard.service.PlatformDashboardService;
import com.vrevium.hris.security.AuthenticatedUser;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Phase 8 dashboards. Role-to-endpoint mapping is intentional (D-49): a
 * manager calling the admin endpoint gets 403, not a partial response. Inside
 * an endpoint, the service nulls out sections the caller cannot read.
 */
@RestController
@RequestMapping("/api/v1/dashboard")
public class DashboardController {

    private final AdminDashboardService adminDashboardService;
    private final ManagerDashboardService managerDashboardService;
    private final EmployeeDashboardService employeeDashboardService;
    private final PlatformDashboardService platformDashboardService;

    public DashboardController(
            AdminDashboardService adminDashboardService,
            ManagerDashboardService managerDashboardService,
            EmployeeDashboardService employeeDashboardService,
            PlatformDashboardService platformDashboardService) {
        this.adminDashboardService = adminDashboardService;
        this.managerDashboardService = managerDashboardService;
        this.employeeDashboardService = employeeDashboardService;
        this.platformDashboardService = platformDashboardService;
    }

    @GetMapping("/admin")
    @PreAuthorize("""
            hasAnyAuthority(
                'EMPLOYEE_READ',
                'ATTENDANCE_READ',
                'LEAVE_REQUEST_READ')
            """)
    public AdminDashboardResponse admin(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return adminDashboardService.getDashboard(principal);
    }

    @GetMapping("/manager")
    @PreAuthorize("""
            hasAnyAuthority(
                'EMPLOYEE_READ_TEAM',
                'ATTENDANCE_TEAM_READ',
                'LEAVE_REQUEST_READ_TEAM')
            """)
    public ManagerDashboardResponse manager(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return managerDashboardService.getDashboard(principal);
    }

    @GetMapping("/employee")
    @PreAuthorize("""
            hasAnyAuthority(
                'ATTENDANCE_SELF_READ',
                'LEAVE_BALANCE_SELF_READ',
                'EMPLOYEE_READ_SELF')
            """)
    public EmployeeDashboardResponse employee(
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return employeeDashboardService.getDashboard(principal);
    }

    @GetMapping("/platform")
    @PreAuthorize(PlatformRoles.HAS_ANY_PLATFORM_ROLE)
    public PlatformDashboardResponse platform() {
        return platformDashboardService.getDashboard();
    }
}

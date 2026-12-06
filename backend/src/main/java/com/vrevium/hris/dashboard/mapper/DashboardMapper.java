package com.vrevium.hris.dashboard.mapper;

import com.vrevium.hris.att.entity.AttendanceHoliday;
import com.vrevium.hris.dashboard.dto.UpcomingHoliday;
import com.vrevium.hris.emp.entity.Employee;

/**
 * Small presentation helpers shared by the dashboard services. No business
 * rules live here: the mapper only turns already-loaded rows into response
 * records.
 */
public final class DashboardMapper {

    private DashboardMapper() {
    }

    public static String employeeName(Employee employee) {
        if (employee == null) {
            return null;
        }
        StringBuilder name = new StringBuilder(employee.getFirstName());
        if (employee.getMiddleName() != null && !employee.getMiddleName().isBlank()) {
            name.append(' ').append(employee.getMiddleName());
        }
        if (employee.getLastName() != null && !employee.getLastName().isBlank()) {
            name.append(' ').append(employee.getLastName());
        }
        return name.toString().trim();
    }

    public static UpcomingHoliday toUpcomingHoliday(
            AttendanceHoliday holiday, String workLocationName) {
        return new UpcomingHoliday(
                holiday.getHolidayDate(),
                holiday.getHolidayName(),
                holiday.getApplicableWorkLocationId(),
                workLocationName);
    }
}

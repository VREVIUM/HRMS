package com.vrevium.hris.att.service;

import com.vrevium.hris.att.entity.AttendanceHoliday;
import com.vrevium.hris.att.repository.AttendanceHolidayRepository;
import com.vrevium.hris.common.holiday.HolidayProvider;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Attendance-owned implementation of the cross-module holiday contract. The
 * caller must already be inside a tenant transaction so FORCE RLS scopes the
 * query to the current tenant.
 */
@Component
public class AttendanceHolidayProvider implements HolidayProvider {

    private final AttendanceHolidayRepository holidayRepository;

    public AttendanceHolidayProvider(AttendanceHolidayRepository holidayRepository) {
        this.holidayRepository = holidayRepository;
    }

    @Override
    public Set<LocalDate> holidaysFor(
            UUID tenantId,
            UUID workLocationId,
            LocalDate from,
            LocalDate to) {
        return holidayRepository.findForRange(from, to, workLocationId).stream()
                .map(AttendanceHoliday::getHolidayDate)
                .collect(Collectors.toUnmodifiableSet());
    }
}

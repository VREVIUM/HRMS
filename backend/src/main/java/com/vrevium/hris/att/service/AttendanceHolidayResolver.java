package com.vrevium.hris.att.service;

import com.vrevium.hris.att.entity.AttendanceHoliday;
import com.vrevium.hris.att.repository.AttendanceHolidayRepository;
import com.vrevium.hris.org.entity.Branch;
import com.vrevium.hris.org.entity.WorkLocation;
import com.vrevium.hris.org.repository.BranchRepository;
import com.vrevium.hris.org.repository.WorkLocationRepository;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Resolves which holiday calendar entry applies to an employee's work
 * location. The caller must already be inside a tenant transaction so FORCE
 * RLS scopes every query. A holiday matches when each non-null criterion
 * matches the employee's location/branch/state/establishment scope; a holiday
 * with no criteria is tenant-wide. When several entries match the same date,
 * the most specific scope wins (location > branch > state/establishment >
 * global).
 */
@Component
public class AttendanceHolidayResolver {

    private final AttendanceHolidayRepository holidayRepository;
    private final WorkLocationRepository workLocationRepository;
    private final BranchRepository branchRepository;

    public AttendanceHolidayResolver(
            AttendanceHolidayRepository holidayRepository,
            WorkLocationRepository workLocationRepository,
            BranchRepository branchRepository) {
        this.holidayRepository = holidayRepository;
        this.workLocationRepository = workLocationRepository;
        this.branchRepository = branchRepository;
    }

    public Set<LocalDate> resolvedHolidays(
            UUID workLocationId, LocalDate from, LocalDate to) {
        List<AttendanceHoliday> holidays = holidayRepository.findForRange(from, to);
        if (holidays.isEmpty()) {
            return Set.of();
        }
        Scope scope = resolveScope(workLocationId);
        Set<LocalDate> dates = new LinkedHashSet<>();
        for (AttendanceHoliday holiday : holidays) {
            if (matches(holiday, scope)) {
                dates.add(holiday.getHolidayDate());
            }
        }
        return dates;
    }

    public boolean isHoliday(LocalDate date, UUID workLocationId) {
        return resolvedHoliday(date, workLocationId).isPresent();
    }

    public Optional<AttendanceHoliday> resolvedHoliday(LocalDate date, UUID workLocationId) {
        List<AttendanceHoliday> candidates = new ArrayList<>();
        Scope scope = resolveScope(workLocationId);
        for (AttendanceHoliday holiday : holidayRepository.findForRange(date, date)) {
            if (matches(holiday, scope)) {
                candidates.add(holiday);
            }
        }
        return candidates.stream().max(Comparator.comparingInt(this::specificity));
    }

    private Scope resolveScope(UUID workLocationId) {
        UUID branchId = null;
        UUID stateId = null;
        String state = null;
        UUID establishmentTypeId = null;
        if (workLocationId != null) {
            WorkLocation location = workLocationRepository.findActiveById(workLocationId)
                    .orElse(null);
            if (location != null && location.getBranchId() != null) {
                branchId = location.getBranchId();
                Branch branch = branchRepository.findActiveById(branchId).orElse(null);
                if (branch != null) {
                    stateId = branch.getStateId();
                    state = branch.getState();
                    establishmentTypeId = branch.getEstablishmentTypeId();
                }
            }
        }
        return new Scope(workLocationId, branchId, stateId, state, establishmentTypeId);
    }

    private boolean matches(AttendanceHoliday holiday, Scope scope) {
        if (holiday.getApplicableWorkLocationId() != null
                && !holiday.getApplicableWorkLocationId().equals(scope.workLocationId())) {
            return false;
        }
        if (holiday.getApplicableBranchId() != null
                && !holiday.getApplicableBranchId().equals(scope.branchId())) {
            return false;
        }
        if (holiday.getApplicableStateId() != null
                && !holiday.getApplicableStateId().equals(scope.stateId())) {
            return false;
        }
        if (holiday.getApplicableState() != null
                && (scope.state() == null
                    || !holiday.getApplicableState().equalsIgnoreCase(scope.state()))) {
            return false;
        }
        return holiday.getApplicableEstablishmentTypeId() == null
                || holiday.getApplicableEstablishmentTypeId()
                        .equals(scope.establishmentTypeId());
    }

    private int specificity(AttendanceHoliday holiday) {
        int score = 0;
        if (holiday.getApplicableWorkLocationId() != null) {
            score += 100;
        }
        if (holiday.getApplicableBranchId() != null) {
            score += 50;
        }
        if (holiday.getApplicableStateId() != null || holiday.getApplicableState() != null) {
            score += 20;
        }
        if (holiday.getApplicableEstablishmentTypeId() != null) {
            score += 10;
        }
        return score;
    }

    private record Scope(
            UUID workLocationId,
            UUID branchId,
            UUID stateId,
            String state,
            UUID establishmentTypeId) {
    }
}

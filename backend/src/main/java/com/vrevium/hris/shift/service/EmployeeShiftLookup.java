package com.vrevium.hris.shift.service;

import com.vrevium.hris.shift.entity.Shift;
import com.vrevium.hris.shift.repository.ShiftAssignmentRepository;
import com.vrevium.hris.shift.repository.ShiftRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Optional;
import java.util.UUID;

/**
 * Single implementation of the D-33 shift lookup used by attendance writes and
 * dashboard reads.
 *
 * <p>An overnight shift belongs to the calendar date on which it starts. During
 * the early-morning tail of yesterday's overnight shift the employee is still
 * inside that shift, so the previous day's assignment is the active one; after
 * the shift end the current day's assignment applies.</p>
 */
@Service
public class EmployeeShiftLookup {

    private final ShiftAssignmentRepository assignmentRepository;
    private final ShiftRepository shiftRepository;

    public EmployeeShiftLookup(
            ShiftAssignmentRepository assignmentRepository,
            ShiftRepository shiftRepository) {
        this.assignmentRepository = assignmentRepository;
        this.shiftRepository = shiftRepository;
    }

    public Optional<Shift> shiftOn(UUID employeeId, LocalDate date) {
        return assignmentRepository.findCurrent(employeeId, date)
                .flatMap(assignment -> shiftRepository.findById(assignment.getShiftId()));
    }

    /**
     * True when the current tenant-local wall-clock time is still inside an
     * overnight shift that started yesterday.
     */
    public boolean isActiveOvernightTail(Shift previousShift, LocalTime localTime) {
        return previousShift != null
                && previousShift.isOvernight()
                && localTime.isBefore(previousShift.getEndTime());
    }
}

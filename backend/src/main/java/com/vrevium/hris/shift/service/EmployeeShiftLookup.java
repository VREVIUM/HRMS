package com.vrevium.hris.shift.service;

import com.vrevium.hris.shift.entity.Shift;
import com.vrevium.hris.shift.entity.ShiftSwapRequest;
import com.vrevium.hris.shift.repository.ShiftAssignmentRepository;
import com.vrevium.hris.shift.repository.ShiftRepository;
import com.vrevium.hris.shift.repository.ShiftSwapRequestRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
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
    private final ShiftRotationService rotationService;
    private final ShiftSwapRequestRepository swapRepository;

    public EmployeeShiftLookup(
            ShiftAssignmentRepository assignmentRepository,
            ShiftRepository shiftRepository,
            ShiftRotationService rotationService,
            ShiftSwapRequestRepository swapRepository) {
        this.assignmentRepository = assignmentRepository;
        this.shiftRepository = shiftRepository;
        this.rotationService = rotationService;
        this.swapRepository = swapRepository;
    }

    /**
     * Resolution order: an approved swap for the date (the employee works the
     * colleague's shift), then an active rotation assignment, then the plain
     * effective-dated shift assignment.
     */
    public Optional<Shift> shiftOn(UUID employeeId, LocalDate date) {
        List<ShiftSwapRequest> swaps =
                swapRepository.findApprovedForEmployeeOnDate(employeeId, date);
        if (!swaps.isEmpty()) {
            ShiftSwapRequest swap = swaps.get(0);
            UUID counterpart = swap.getRequesterId().equals(employeeId)
                    ? swap.getTargetEmployeeId()
                    : swap.getRequesterId();
            return assignedShift(counterpart, date);
        }
        return assignedShift(employeeId, date);
    }

    private Optional<Shift> assignedShift(UUID employeeId, LocalDate date) {
        Optional<Shift> rotation = rotationService.shiftOn(employeeId, date);
        if (rotation.isPresent()) {
            return rotation;
        }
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

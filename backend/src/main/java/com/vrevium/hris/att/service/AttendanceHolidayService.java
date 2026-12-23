package com.vrevium.hris.att.service;

import com.vrevium.hris.att.dto.AttendanceHolidayRequest;
import com.vrevium.hris.att.dto.AttendanceHolidayResponse;
import com.vrevium.hris.att.entity.AttendanceHoliday;
import com.vrevium.hris.att.mapper.AttendanceMapper;
import com.vrevium.hris.att.repository.AttendanceHolidayRepository;
import com.vrevium.hris.att.validation.AttendanceValidation;
import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.org.entity.Branch;
import com.vrevium.hris.org.entity.EstablishmentType;
import com.vrevium.hris.org.entity.WorkLocation;
import com.vrevium.hris.org.repository.BranchRepository;
import com.vrevium.hris.org.repository.EstablishmentTypeRepository;
import com.vrevium.hris.org.repository.WorkLocationRepository;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class AttendanceHolidayService {

    private final AttendanceHolidayRepository holidayRepository;
    private final WorkLocationRepository workLocationRepository;
    private final BranchRepository branchRepository;
    private final EstablishmentTypeRepository establishmentTypeRepository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;

    public AttendanceHolidayService(
            AttendanceHolidayRepository holidayRepository,
            WorkLocationRepository workLocationRepository,
            BranchRepository branchRepository,
            EstablishmentTypeRepository establishmentTypeRepository,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor,
            AuditService auditService) {
        this.holidayRepository = holidayRepository;
        this.workLocationRepository = workLocationRepository;
        this.branchRepository = branchRepository;
        this.establishmentTypeRepository = establishmentTypeRepository;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
    }

    public List<AttendanceHolidayResponse> list(
            LocalDate from,
            LocalDate to,
            UUID workLocationId,
            UUID branchId,
            UUID stateId,
            String state,
            UUID establishmentTypeId,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        if (from != null && to != null) {
            AttendanceValidation.validateRange(from, to);
        }
        String normalizedState = AttendanceValidation.normalizeOptional(state);
        return transactionCallback.executeInTenant(tenantId, () -> {
            List<AttendanceHoliday> holidays = holidayRepository.findAllActive().stream()
                    .filter(holiday -> from == null
                            || !holiday.getHolidayDate().isBefore(from))
                    .filter(holiday -> to == null
                            || !holiday.getHolidayDate().isAfter(to))
                    .filter(holiday -> matchesFilter(holiday, workLocationId, branchId,
                            stateId, normalizedState, establishmentTypeId))
                    .toList();
            Map<UUID, String> locationNames = new HashMap<>();
            for (UUID id : ids(holidays, AttendanceHoliday::getApplicableWorkLocationId)) {
                workLocationRepository.findActiveById(id).ifPresent(location ->
                        locationNames.put(location.getWorkLocationId(),
                                location.getWorkLocationName()));
            }
            Map<UUID, String> branchNames = new HashMap<>();
            for (UUID id : ids(holidays, AttendanceHoliday::getApplicableBranchId)) {
                branchRepository.findActiveById(id).ifPresent(branch ->
                        branchNames.put(branch.getBranchId(), branch.getBranchName()));
            }
            Map<UUID, String> establishmentNames = new HashMap<>();
            for (UUID id : ids(holidays, AttendanceHoliday::getApplicableEstablishmentTypeId)) {
                establishmentTypeRepository.findActiveById(id).ifPresent(type ->
                        establishmentNames.put(type.getEstablishmentTypeId(),
                                type.getTypeName()));
            }
            return holidays.stream()
                    .map(holiday -> AttendanceMapper.toResponse(
                            holiday,
                            locationNames.get(holiday.getApplicableWorkLocationId()),
                            branchNames.get(holiday.getApplicableBranchId()),
                            establishmentNames.get(holiday.getApplicableEstablishmentTypeId())))
                    .toList();
        });
    }

    public AttendanceHolidayResponse create(
            AttendanceHolidayRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        return transactionCallback.executeInTenant(tenantId, () -> {
            String state = validateScope(request);
            if (duplicateExists(request, state, null)) {
                throw AttendanceValidation.holidayDuplicate(request.holidayDate());
            }
            AttendanceHoliday holiday = new AttendanceHoliday(
                    tenantId,
                    request.holidayDate(),
                    request.holidayName().trim(),
                    request.applicableWorkLocationId(),
                    request.applicableBranchId(),
                    request.applicableStateId(),
                    state,
                    request.applicableEstablishmentTypeId(),
                    AttendanceValidation.normalizeOptional(request.description()),
                    actorId);
            AttendanceHoliday saved = holidayRepository.saveAndFlush(holiday);
            auditService.record("HOLIDAY_CREATED", "HOLIDAY", saved.getHolidayId(),
                    auditMetadata(saved));
            return toResponse(saved);
        });
    }

    public AttendanceHolidayResponse update(
            UUID holidayId, AttendanceHolidayRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        return transactionCallback.executeInTenant(tenantId, () -> {
            AttendanceHoliday holiday = holidayRepository.findActiveById(holidayId)
                    .orElseThrow(() -> AttendanceValidation.notFound("Holiday"));
            String state = validateScope(request);
            if (duplicateExists(request, state, holidayId)) {
                throw AttendanceValidation.holidayDuplicate(request.holidayDate());
            }
            holiday.update(
                    request.holidayDate(),
                    request.holidayName().trim(),
                    request.applicableWorkLocationId(),
                    request.applicableBranchId(),
                    request.applicableStateId(),
                    state,
                    request.applicableEstablishmentTypeId(),
                    AttendanceValidation.normalizeOptional(request.description()),
                    actorId);
            AttendanceHoliday saved = holidayRepository.saveAndFlush(holiday);
            auditService.record("HOLIDAY_UPDATED", "HOLIDAY", saved.getHolidayId(),
                    auditMetadata(saved));
            return toResponse(saved);
        });
    }

    public void delete(UUID holidayId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        transactionCallback.executeInTenant(tenantId, () -> {
            AttendanceHoliday holiday = holidayRepository.findActiveById(holidayId)
                    .orElseThrow(() -> AttendanceValidation.notFound("Holiday"));
            holiday.softDelete(actorId);
            holidayRepository.saveAndFlush(holiday);
            auditService.record("HOLIDAY_DELETED", "HOLIDAY", holiday.getHolidayId(),
                    auditMetadata(holiday));
            return null;
        });
    }

    private boolean duplicateExists(
            AttendanceHolidayRequest request, String state, UUID excludedId) {
        return holidayRepository.findForRange(request.holidayDate(), request.holidayDate())
                .stream()
                .filter(existing -> excludedId == null
                        || !existing.getHolidayId().equals(excludedId))
                .anyMatch(existing -> same(existing.getApplicableWorkLocationId(),
                                request.applicableWorkLocationId())
                        && same(existing.getApplicableBranchId(), request.applicableBranchId())
                        && same(existing.getApplicableStateId(), request.applicableStateId())
                        && sameState(existing.getApplicableState(), state)
                        && same(existing.getApplicableEstablishmentTypeId(),
                                request.applicableEstablishmentTypeId()));
    }

    private boolean matchesFilter(
            AttendanceHoliday holiday,
            UUID workLocationId,
            UUID branchId,
            UUID stateId,
            String state,
            UUID establishmentTypeId) {
        return (workLocationId == null || holiday.getApplicableWorkLocationId() == null
                    || holiday.getApplicableWorkLocationId().equals(workLocationId))
                && (branchId == null || holiday.getApplicableBranchId() == null
                    || holiday.getApplicableBranchId().equals(branchId))
                && (stateId == null || holiday.getApplicableStateId() == null
                    || holiday.getApplicableStateId().equals(stateId))
                && (state == null || holiday.getApplicableState() == null
                    || holiday.getApplicableState().equalsIgnoreCase(state))
                && (establishmentTypeId == null
                    || holiday.getApplicableEstablishmentTypeId() == null
                    || holiday.getApplicableEstablishmentTypeId().equals(establishmentTypeId));
    }

    private boolean same(UUID left, UUID right) {
        return java.util.Objects.equals(left, right);
    }

    private boolean sameState(String left, String right) {
        if (left == null || right == null) {
            return left == null && right == null;
        }
        return left.equalsIgnoreCase(right);
    }

    private String validateScope(AttendanceHolidayRequest request) {
        if (request.applicableWorkLocationId() != null
                && workLocationRepository.findActiveById(request.applicableWorkLocationId())
                        .isEmpty()) {
            throw AttendanceValidation.validationError("Work location was not found");
        }
        if (request.applicableBranchId() != null
                && branchRepository.findActiveById(request.applicableBranchId()).isEmpty()) {
            throw AttendanceValidation.validationError("Branch was not found");
        }
        if (request.applicableEstablishmentTypeId() != null
                && establishmentTypeRepository
                        .findActiveById(request.applicableEstablishmentTypeId()).isEmpty()) {
            throw AttendanceValidation.validationError("Establishment type was not found");
        }
        return AttendanceValidation.normalizeOptional(request.applicableState());
    }

    private Map<String, Object> auditMetadata(AttendanceHoliday holiday) {
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("holidayDate", holiday.getHolidayDate().toString());
        if (holiday.getApplicableWorkLocationId() != null) {
            metadata.put("applicableWorkLocationId",
                    holiday.getApplicableWorkLocationId().toString());
        }
        if (holiday.getApplicableBranchId() != null) {
            metadata.put("applicableBranchId", holiday.getApplicableBranchId().toString());
        }
        if (holiday.getApplicableStateId() != null) {
            metadata.put("applicableStateId", holiday.getApplicableStateId().toString());
        }
        if (holiday.getApplicableState() != null) {
            metadata.put("applicableState", holiday.getApplicableState());
        }
        if (holiday.getApplicableEstablishmentTypeId() != null) {
            metadata.put("applicableEstablishmentTypeId",
                    holiday.getApplicableEstablishmentTypeId().toString());
        }
        return metadata;
    }

    private Set<UUID> ids(
            List<AttendanceHoliday> holidays,
            java.util.function.Function<AttendanceHoliday, UUID> extractor) {
        Set<UUID> ids = new HashSet<>();
        for (AttendanceHoliday holiday : holidays) {
            UUID id = extractor.apply(holiday);
            if (id != null) {
                ids.add(id);
            }
        }
        return ids;
    }

    private AttendanceHolidayResponse toResponse(AttendanceHoliday holiday) {
        String locationName = holiday.getApplicableWorkLocationId() == null
                ? null
                : workLocationRepository.findActiveById(holiday.getApplicableWorkLocationId())
                        .map(WorkLocation::getWorkLocationName)
                        .orElse(null);
        String branchName = holiday.getApplicableBranchId() == null
                ? null
                : branchRepository.findActiveById(holiday.getApplicableBranchId())
                        .map(Branch::getBranchName)
                        .orElse(null);
        String establishmentTypeName = holiday.getApplicableEstablishmentTypeId() == null
                ? null
                : establishmentTypeRepository
                        .findActiveById(holiday.getApplicableEstablishmentTypeId())
                        .map(EstablishmentType::getTypeName)
                        .orElse(null);
        return AttendanceMapper.toResponse(
                holiday, locationName, branchName, establishmentTypeName);
    }
}

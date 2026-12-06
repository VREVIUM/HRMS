package com.vrevium.hris.att.service;

import com.vrevium.hris.att.dto.AttendanceHolidayRequest;
import com.vrevium.hris.att.dto.AttendanceHolidayResponse;
import com.vrevium.hris.att.entity.AttendanceHoliday;
import com.vrevium.hris.att.mapper.AttendanceMapper;
import com.vrevium.hris.att.repository.AttendanceHolidayRepository;
import com.vrevium.hris.att.validation.AttendanceValidation;
import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.org.entity.WorkLocation;
import com.vrevium.hris.org.repository.WorkLocationRepository;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class AttendanceHolidayService {

    private final AttendanceHolidayRepository holidayRepository;
    private final WorkLocationRepository workLocationRepository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;

    public AttendanceHolidayService(
            AttendanceHolidayRepository holidayRepository,
            WorkLocationRepository workLocationRepository,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor,
            AuditService auditService) {
        this.holidayRepository = holidayRepository;
        this.workLocationRepository = workLocationRepository;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
    }

    public List<AttendanceHolidayResponse> list(
            LocalDate from,
            LocalDate to,
            UUID workLocationId,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        if (from != null && to != null) {
            AttendanceValidation.validateRange(from, to);
        }
        return transactionCallback.executeInTenant(tenantId, () -> {
            List<AttendanceHoliday> holidays =
                    holidayRepository.search(from, to, workLocationId);
            Map<UUID, String> locationNames = new HashMap<>();
            for (UUID id : workLocationIds(holidays)) {
                workLocationRepository.findActiveById(id).ifPresent(location ->
                        locationNames.put(location.getWorkLocationId(), location.getWorkLocationName()));
            }
            return holidays.stream()
                    .map(holiday -> AttendanceMapper.toResponse(
                            holiday,
                            holiday.getApplicableWorkLocationId() == null
                                    ? null
                                    : locationNames.get(holiday.getApplicableWorkLocationId())))
                    .toList();
        });
    }

    public AttendanceHolidayResponse create(
            AttendanceHolidayRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        return transactionCallback.executeInTenant(tenantId, () -> {
            validateWorkLocation(request.applicableWorkLocationId());
            if (holidayRepository.existsScope(
                    request.holidayDate(), request.applicableWorkLocationId())) {
                throw AttendanceValidation.holidayDuplicate(request.holidayDate());
            }
            AttendanceHoliday holiday = new AttendanceHoliday(
                    tenantId,
                    request.holidayDate(),
                    request.holidayName().trim(),
                    request.applicableWorkLocationId(),
                    AttendanceValidation.normalizeOptional(request.description()),
                    actorId);
            AttendanceHoliday saved = holidayRepository.saveAndFlush(holiday);
            auditService.record("HOLIDAY_CREATED", "HOLIDAY", saved.getHolidayId(),
                    Map.of("holidayDate", saved.getHolidayDate()));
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
            validateWorkLocation(request.applicableWorkLocationId());
            if (holidayRepository.existsScopeExcluding(
                    request.holidayDate(),
                    request.applicableWorkLocationId(),
                    holidayId)) {
                throw AttendanceValidation.holidayDuplicate(request.holidayDate());
            }
            holiday.update(
                    request.holidayDate(),
                    request.holidayName().trim(),
                    request.applicableWorkLocationId(),
                    AttendanceValidation.normalizeOptional(request.description()),
                    actorId);
            AttendanceHoliday saved = holidayRepository.saveAndFlush(holiday);
            auditService.record("HOLIDAY_UPDATED", "HOLIDAY", saved.getHolidayId(),
                    Map.of("holidayDate", saved.getHolidayDate()));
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
                    Map.of("holidayDate", holiday.getHolidayDate()));
            return null;
        });
    }

    private void validateWorkLocation(UUID workLocationId) {
        if (workLocationId != null
                && workLocationRepository.findActiveById(workLocationId).isEmpty()) {
            throw AttendanceValidation.validationError("Work location was not found");
        }
    }

    private Set<UUID> workLocationIds(List<AttendanceHoliday> holidays) {
        Set<UUID> ids = new HashSet<>();
        for (AttendanceHoliday holiday : holidays) {
            if (holiday.getApplicableWorkLocationId() != null) {
                ids.add(holiday.getApplicableWorkLocationId());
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
        return AttendanceMapper.toResponse(holiday, locationName);
    }
}

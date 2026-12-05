package com.vrevium.hris.att.service;

import com.vrevium.hris.att.dto.AttendancePeriodLockRequest;
import com.vrevium.hris.att.dto.AttendancePeriodLockResponse;
import com.vrevium.hris.att.entity.AttendancePeriodLock;
import com.vrevium.hris.att.mapper.AttendanceMapper;
import com.vrevium.hris.att.repository.AttendancePeriodLockRepository;
import com.vrevium.hris.att.validation.AttendanceValidation;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Service
public class AttendancePeriodLockService {

    private final AttendancePeriodLockRepository lockRepository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;

    public AttendancePeriodLockService(
            AttendancePeriodLockRepository lockRepository,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor) {
        this.lockRepository = lockRepository;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
    }

    public List<AttendancePeriodLockResponse> list(Integer year, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () ->
                lockRepository.findAllForYear(year).stream()
                        .map(AttendanceMapper::toResponse)
                        .toList());
    }

    public AttendancePeriodLockResponse lock(
            AttendancePeriodLockRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        AttendanceValidation.validatePeriod(request.year(), request.month());
        return transactionCallback.executeInTenant(tenantId, () -> {
            if (lockRepository.existsActiveLock(request.year(), request.month())) {
                throw AttendanceValidation.periodAlreadyLocked(request.year(), request.month());
            }
            AttendancePeriodLock lock = new AttendancePeriodLock(
                    tenantId, request.year(), request.month(), actorId);
            return AttendanceMapper.toResponse(lockRepository.saveAndFlush(lock));
        });
    }

    public AttendancePeriodLockResponse reopen(UUID periodLockId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        return transactionCallback.executeInTenant(tenantId, () -> {
            AttendancePeriodLock lock = lockRepository.findActiveById(periodLockId)
                    .orElseThrow(() -> AttendanceValidation.notFound("Attendance period lock"));
            if (!lock.isLocked()) {
                throw new BusinessException(
                        HttpStatus.CONFLICT,
                        "ATTENDANCE_PERIOD_NOT_LOCKED",
                        "This attendance period is already open");
            }
            lock.reopen(actorId);
            return AttendanceMapper.toResponse(lockRepository.saveAndFlush(lock));
        });
    }

    /**
     * Must be called inside the tenant transaction. An active lock blocks
     * employee-initiated attendance changes; authorized HR corrections remain
     * possible and are recorded in the attendance history.
     */
    public boolean isLocked(LocalDate attendanceDate) {
        return lockRepository.existsActiveLock(
                attendanceDate.getYear(), attendanceDate.getMonthValue());
    }
}

package com.vrevium.hris.att.repository;

import com.vrevium.hris.att.entity.AttendanceRecord;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AttendanceRecordRepository extends JpaRepository<AttendanceRecord, UUID> {

    @Query("""
            select r from AttendanceRecord r
            where r.attendanceId = :id and r.isDeleted = false
            """)
    Optional<AttendanceRecord> findActiveById(@Param("id") UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select r from AttendanceRecord r
            where r.attendanceId = :id and r.isDeleted = false
            """)
    Optional<AttendanceRecord> findActiveByIdForUpdate(@Param("id") UUID id);

    @Query("""
            select r from AttendanceRecord r
            where r.employeeId = :employeeId
              and r.attendanceDate between :from and :to
              and r.isDeleted = false
            order by r.attendanceDate asc
            """)
    List<AttendanceRecord> findForEmployee(
            @Param("employeeId") UUID employeeId,
            @Param("from") LocalDate from,
            @Param("to") LocalDate to);

    @Query("""
            select r from AttendanceRecord r
            where r.employeeId = :employeeId
              and r.attendanceDate = :date
              and r.isDeleted = false
            """)
    Optional<AttendanceRecord> findActiveByEmployeeAndDate(
            @Param("employeeId") UUID employeeId,
            @Param("date") LocalDate date);

    @Query("""
            select r from AttendanceRecord r
            where r.employeeId = :employeeId
              and r.checkInAt is not null
              and r.checkOutAt is null
              and r.isDeleted = false
            order by r.checkInAt desc
            """)
    List<AttendanceRecord> findOpenCheckIns(@Param("employeeId") UUID employeeId);

    @Query("""
            select r from AttendanceRecord r
            where r.isDeleted = false
              and r.attendanceDate between :from and :to
              and (cast(:employeeId as uuid) is null or r.employeeId = :employeeId)
              and (cast(:status as string) is null or r.attendanceStatus = :status)
            """)
    Page<AttendanceRecord> searchTenant(
            @Param("from") LocalDate from,
            @Param("to") LocalDate to,
            @Param("employeeId") UUID employeeId,
            @Param("status") String status,
            Pageable pageable);

    @Query("""
            select r from AttendanceRecord r
            where r.isDeleted = false
              and r.attendanceDate between :from and :to
              and (cast(:employeeId as uuid) is null or r.employeeId = :employeeId)
              and (cast(:status as string) is null or r.attendanceStatus = :status)
              and r.employeeId in :employeeIds
            """)
    Page<AttendanceRecord> searchScoped(
            @Param("from") LocalDate from,
            @Param("to") LocalDate to,
            @Param("employeeId") UUID employeeId,
            @Param("status") String status,
            @Param("employeeIds") Collection<UUID> employeeIds,
            Pageable pageable);
}

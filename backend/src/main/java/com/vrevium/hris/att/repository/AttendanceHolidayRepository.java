package com.vrevium.hris.att.repository;

import com.vrevium.hris.att.entity.AttendanceHoliday;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AttendanceHolidayRepository extends JpaRepository<AttendanceHoliday, UUID> {

    @Query("""
            select h from AttendanceHoliday h
            where h.holidayId = :id and h.isDeleted = false
            """)
    Optional<AttendanceHoliday> findActiveById(@Param("id") UUID id);

    @Query("""
            select h from AttendanceHoliday h
            where h.isDeleted = false
              and (cast(:from as date) is null or h.holidayDate >= :from)
              and (cast(:to as date) is null or h.holidayDate <= :to)
              and (cast(:workLocationId as uuid) is null
                   or h.applicableWorkLocationId is null
                   or h.applicableWorkLocationId = :workLocationId)
            order by h.holidayDate asc, h.holidayName asc
            """)
    List<AttendanceHoliday> search(
            @Param("from") LocalDate from,
            @Param("to") LocalDate to,
            @Param("workLocationId") UUID workLocationId);

    /**
     * A tenant-wide holiday (null location) always matches. A location holiday
     * matches only when the employee has the same work location.
     */
    @Query("""
            select h from AttendanceHoliday h
            where h.holidayDate = :date
              and h.isDeleted = false
              and (h.applicableWorkLocationId is null
                   or (:workLocationId is not null
                       and h.applicableWorkLocationId = :workLocationId))
            order by h.applicableWorkLocationId nulls last, h.holidayName asc
            """)
    List<AttendanceHoliday> findForDate(
            @Param("date") LocalDate date,
            @Param("workLocationId") UUID workLocationId);

    @Query("""
            select h from AttendanceHoliday h
            where h.isDeleted = false
              and h.holidayDate between :from and :to
              and (h.applicableWorkLocationId is null
                   or (:workLocationId is not null
                       and h.applicableWorkLocationId = :workLocationId))
            order by h.holidayDate asc
            """)
    List<AttendanceHoliday> findForRange(
            @Param("from") LocalDate from,
            @Param("to") LocalDate to,
            @Param("workLocationId") UUID workLocationId);

    @Query("""
            select count(h) > 0 from AttendanceHoliday h
            where h.holidayDate = :date
              and h.isDeleted = false
              and ((cast(:workLocationId as uuid) is null and h.applicableWorkLocationId is null)
                   or (:workLocationId is not null
                       and h.applicableWorkLocationId = :workLocationId))
            """)
    boolean existsScope(
            @Param("date") LocalDate date,
            @Param("workLocationId") UUID workLocationId);

    @Query("""
            select count(h) > 0 from AttendanceHoliday h
            where h.holidayDate = :date
              and h.isDeleted = false
              and h.holidayId <> :excludedId
              and ((cast(:workLocationId as uuid) is null and h.applicableWorkLocationId is null)
                   or (:workLocationId is not null
                       and h.applicableWorkLocationId = :workLocationId))
            """)
    boolean existsScopeExcluding(
            @Param("date") LocalDate date,
            @Param("workLocationId") UUID workLocationId,
            @Param("excludedId") UUID excludedId);
}

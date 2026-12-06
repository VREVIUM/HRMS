package com.vrevium.hris.lev.repository;

import com.vrevium.hris.lev.entity.LeavePolicy;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface LeavePolicyRepository extends JpaRepository<LeavePolicy, UUID> {

    @Query("""
            select p from LeavePolicy p
            where p.leavePolicyId = :id and p.isDeleted = false
            """)
    Optional<LeavePolicy> findActiveById(@Param("id") UUID id);

    @Query("""
            select p from LeavePolicy p
            where p.isDeleted = false
              and (cast(:leaveTypeId as uuid) is null or p.leaveTypeId = :leaveTypeId)
              and (cast(:workLocationId as uuid) is null
                   or p.applicableWorkLocationId is null
                   or p.applicableWorkLocationId = :workLocationId)
            order by p.leaveTypeId asc, p.effectiveFrom desc, p.createdAt desc
            """)
    List<LeavePolicy> search(
            @Param("leaveTypeId") UUID leaveTypeId,
            @Param("workLocationId") UUID workLocationId);

    /**
     * Location-specific policy wins over a tenant-wide policy. If both exist
     * for the same type and date, the first row is the specific one.
     */
    @Query("""
            select p from LeavePolicy p
            where p.leaveTypeId = :leaveTypeId
              and p.isDeleted = false
              and p.isActive = true
              and p.effectiveFrom <= :onDate
              and (p.effectiveTo is null or p.effectiveTo >= :onDate)
              and (p.applicableWorkLocationId is null
                   or (:workLocationId is not null
                       and p.applicableWorkLocationId = :workLocationId))
            order by case when p.applicableWorkLocationId is null then 1 else 0 end,
                     p.effectiveFrom desc,
                     p.createdAt desc
            """)
    List<LeavePolicy> findApplicable(
            @Param("leaveTypeId") UUID leaveTypeId,
            @Param("workLocationId") UUID workLocationId,
            @Param("onDate") LocalDate onDate);

    @Query("""
            select p from LeavePolicy p
            where p.isDeleted = false
              and p.isActive = true
              and p.effectiveFrom <= :yearEnd
              and (p.effectiveTo is null or p.effectiveTo >= :yearStart)
            order by p.leaveTypeId asc, p.effectiveFrom desc, p.createdAt desc
            """)
    List<LeavePolicy> findActiveForYear(
            @Param("yearStart") LocalDate yearStart,
            @Param("yearEnd") LocalDate yearEnd);

    @Query("""
            select count(p) > 0 from LeavePolicy p
            where p.isDeleted = false
              and p.isActive = true
              and p.leaveTypeId = :leaveTypeId
            """)
    boolean existsActiveForLeaveType(@Param("leaveTypeId") UUID leaveTypeId);

    @Query("""
            select count(p) > 0 from LeavePolicy p
            where p.isDeleted = false
              and p.isActive = true
              and p.leaveTypeId = :leaveTypeId
              and p.effectiveFrom <= :toBound
              and (p.effectiveTo is null or p.effectiveTo >= :from)
              and ((cast(:workLocationId as uuid) is null
                    and p.applicableWorkLocationId is null)
                   or (:workLocationId is not null
                       and p.applicableWorkLocationId = :workLocationId))
              and (cast(:excludedId as uuid) is null
                   or p.leavePolicyId <> :excludedId)
            """)
    boolean existsOverlapping(
            @Param("leaveTypeId") UUID leaveTypeId,
            @Param("workLocationId") UUID workLocationId,
            @Param("from") LocalDate from,
            @Param("toBound") LocalDate toBound,
            @Param("excludedId") UUID excludedId);
}

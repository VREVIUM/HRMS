package com.vrevium.hris.emp.repository;

import com.vrevium.hris.emp.entity.Employee;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EmployeeRepository extends JpaRepository<Employee, UUID> {

    @Query("select e from Employee e where e.employeeId = :id and e.isDeleted = false")
    Optional<Employee> findActiveById(@Param("id") UUID id);

    @Query("""
            select e from Employee e
            where e.isDeleted = false and lower(e.officialEmail) = lower(:email)
            """)
    Optional<Employee> findActiveByOfficialEmail(@Param("email") String email);

    @Query("""
            select count(e) > 0 from Employee e
            where e.isDeleted = false and lower(e.employeeCode) = lower(:code)
            """)
    boolean existsActiveCode(@Param("code") String code);

    @Query("""
            select count(e) > 0 from Employee e
            where e.isDeleted = false
              and lower(e.employeeCode) = lower(:code)
              and e.employeeId <> :excludedId
            """)
    boolean existsActiveCodeExcluding(
            @Param("code") String code,
            @Param("excludedId") UUID excludedId);

    @Query("""
            select count(e) > 0 from Employee e
            where e.isDeleted = false and lower(e.officialEmail) = lower(:email)
            """)
    boolean existsActiveOfficialEmail(@Param("email") String email);

    @Query("""
            select count(e) > 0 from Employee e
            where e.isDeleted = false
              and lower(e.officialEmail) = lower(:email)
              and e.employeeId <> :excludedId
            """)
    boolean existsActiveOfficialEmailExcluding(
            @Param("email") String email,
            @Param("excludedId") UUID excludedId);

    @Query("""
            select e from Employee e
            where e.isDeleted = false
              and (cast(:q as string) is null
                   or lower(e.firstName) like :q
                   or lower(e.middleName) like :q
                   or lower(e.lastName) like :q
                   or lower(e.employeeCode) like :q
                   or lower(e.officialEmail) like :q)
              and (cast(:departmentId as uuid) is null or e.departmentId = :departmentId)
              and (cast(:designationId as uuid) is null or e.designationId = :designationId)
              and (cast(:branchId as uuid) is null
                   or e.workLocationId in (
                       select w.workLocationId from WorkLocation w
                       where w.branchId = :branchId and w.isDeleted = false))
              and (cast(:employmentStatus as string) is null
                   or e.employmentStatus = :employmentStatus)
              and (cast(:reportingManagerId as uuid) is null
                   or e.reportingManagerId = :reportingManagerId)
            """)
    Page<Employee> search(
            @Param("q") String q,
            @Param("departmentId") UUID departmentId,
            @Param("designationId") UUID designationId,
            @Param("branchId") UUID branchId,
            @Param("employmentStatus") String employmentStatus,
            @Param("reportingManagerId") UUID reportingManagerId,
            Pageable pageable);

    @Query("""
            select e from Employee e
            where e.isDeleted = false and e.reportingManagerId = :managerId
            order by e.firstName asc, e.lastName asc
            """)
    List<Employee> findDirectReports(@Param("managerId") UUID managerId);

    @Query("select e from Employee e where e.isDeleted = false and e.employeeId in :ids")
    List<Employee> findActiveByIds(@Param("ids") Collection<UUID> ids);

    @Query("""
            select e from Employee e
            where e.isDeleted = false
              and e.isActive = true
              and e.employmentStatus = 'ACTIVE'
            order by e.employeeCode asc
            """)
    List<Employee> findActiveEmployees();
}

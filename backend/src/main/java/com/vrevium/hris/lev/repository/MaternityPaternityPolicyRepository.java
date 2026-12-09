package com.vrevium.hris.lev.repository;

import com.vrevium.hris.lev.entity.MaternityPaternityPolicy;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MaternityPaternityPolicyRepository
        extends JpaRepository<MaternityPaternityPolicy, UUID> {

    @Query("""
            select p from MaternityPaternityPolicy p
            where p.isDeleted = false
            order by p.createdAt desc
            """)
    List<MaternityPaternityPolicy> findAllVisible();

    @Query("""
            select p from MaternityPaternityPolicy p
            where p.leaveTypeId = :leaveTypeId
              and p.isDeleted = false
              and p.isActive = true
            """)
    Optional<MaternityPaternityPolicy> findActiveByLeaveType(
            @Param("leaveTypeId") UUID leaveTypeId);
}

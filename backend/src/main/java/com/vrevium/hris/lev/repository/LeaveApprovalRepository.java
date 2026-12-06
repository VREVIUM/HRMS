package com.vrevium.hris.lev.repository;

import com.vrevium.hris.lev.entity.LeaveApproval;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface LeaveApprovalRepository extends JpaRepository<LeaveApproval, UUID> {

    @Query("""
            select a from LeaveApproval a
            where a.leaveRequestId = :leaveRequestId
            order by a.actedAt asc, a.leaveApprovalId asc
            """)
    List<LeaveApproval> findForRequest(@Param("leaveRequestId") UUID leaveRequestId);
}

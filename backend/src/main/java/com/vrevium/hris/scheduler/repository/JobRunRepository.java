package com.vrevium.hris.scheduler.repository;

import com.vrevium.hris.scheduler.entity.JobRun;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface JobRunRepository extends JpaRepository<JobRun, UUID> {

    Optional<JobRun> findTopByTenantIdAndJobNameAndStatusOrderByFinishedAtDesc(
            UUID tenantId, String jobName, String status);

    Optional<JobRun> findTopByTenantIdAndJobNameOrderByStartedAtDesc(
            UUID tenantId, String jobName);

    Optional<JobRun> findFirstByTenantIdAndJobNameAndStatus(
            UUID tenantId, String jobName, String status);
}

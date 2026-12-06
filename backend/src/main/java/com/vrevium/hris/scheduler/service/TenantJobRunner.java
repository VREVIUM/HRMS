package com.vrevium.hris.scheduler.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.observability.HrisMetrics;
import com.vrevium.hris.scheduler.entity.JobRun;
import com.vrevium.hris.scheduler.repository.JobRunRepository;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.entity.Tenant;
import com.vrevium.hris.tenant.repository.TenantRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Runs a job once per active tenant (D-56).
 *
 * <p>Each tenant gets its own transaction and its own sys_job_runs row. A
 * failure is recorded as FAILED and the loop continues with the next tenant;
 * one tenant's data problem can never roll back another tenant's work. The
 * tenant setting is transaction-local, so nothing leaks between iterations.</p>
 */
@Service
public class TenantJobRunner {

    private static final Logger log = LoggerFactory.getLogger(TenantJobRunner.class);
    private static final UUID SYSTEM_ACTOR =
            UUID.fromString("00000000-0000-0000-0000-000000000000");

    private final TenantRepository tenantRepository;
    private final JobRunRepository jobRunRepository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final HrisMetrics metrics;
    private final Map<String, TenantJob> jobs = new HashMap<>();

    public TenantJobRunner(
            TenantRepository tenantRepository,
            JobRunRepository jobRunRepository,
            TenantAwareTransactionCallback transactionCallback,
            HrisMetrics metrics,
            List<TenantJob> tenantJobs) {
        this.tenantRepository = tenantRepository;
        this.jobRunRepository = jobRunRepository;
        this.transactionCallback = transactionCallback;
        this.metrics = metrics;
        for (TenantJob job : tenantJobs) {
            jobs.put(job.name(), job);
        }
    }

    public List<JobRunResult> runForAllTenants(String jobName) {
        TenantJob job = requireJob(jobName);
        List<JobRunResult> results = new ArrayList<>();
        for (Tenant tenant : tenantRepository.findActiveByStatus(Tenant.STATUS_ACTIVE)) {
            results.add(runForTenant(tenant.getTenantId(), job));
        }
        return results;
    }

    public JobRunResult runForTenant(UUID tenantId, String jobName) {
        return runForTenant(tenantId, requireJob(jobName));
    }

    private JobRunResult runForTenant(UUID tenantId, TenantJob job) {
        JobRun started = transactionCallback.executeInTenant(tenantId, () ->
                jobRunRepository.saveAndFlush(
                        new JobRun(tenantId, job.name(), SYSTEM_ACTOR)));
        try {
            int processed = transactionCallback.executeInTenant(tenantId, () -> {
                int count = job.execute(tenantId);
                JobRun managed = jobRunRepository.findById(started.getJobRunId())
                        .orElseThrow(() -> new IllegalStateException(
                                "Job run row disappeared: " + started.getJobRunId()));
                managed.complete(JobRun.STATUS_COMPLETED, count, null);
                jobRunRepository.saveAndFlush(managed);
                return count;
            });
            metrics.jobRun(job.name(), JobRun.STATUS_COMPLETED);
            return new JobRunResult(
                    tenantId, job.name(), JobRun.STATUS_COMPLETED, processed, null);
        } catch (RuntimeException exception) {
            log.error("Scheduled job {} failed for tenant {}",
                    job.name(), tenantId, exception);
            String message = exception.getMessage() == null
                    ? exception.getClass().getSimpleName()
                    : exception.getMessage();
            try {
                transactionCallback.executeInTenant(tenantId, () -> {
                    JobRun managed = jobRunRepository.findById(started.getJobRunId())
                            .orElse(null);
                    if (managed != null
                            && JobRun.STATUS_RUNNING.equals(managed.getStatus())) {
                        managed.complete(JobRun.STATUS_FAILED, 0, message);
                        jobRunRepository.saveAndFlush(managed);
                    }
                    return null;
                });
            } catch (RuntimeException failureRecordException) {
                log.error("Could not record FAILED job run {} for tenant {}",
                        started.getJobRunId(), tenantId, failureRecordException);
            }
            metrics.jobRun(job.name(), JobRun.STATUS_FAILED);
            return new JobRunResult(
                    tenantId, job.name(), JobRun.STATUS_FAILED, 0, message);
        }
    }

    private TenantJob requireJob(String jobName) {
        TenantJob job = jobs.get(jobName);
        if (job == null) {
            throw new IllegalArgumentException("Unknown scheduled job: " + jobName);
        }
        return job;
    }

    public record JobRunResult(
            UUID tenantId,
            String jobName,
            String status,
            int processedCount,
            String errorMessage) {
    }
}

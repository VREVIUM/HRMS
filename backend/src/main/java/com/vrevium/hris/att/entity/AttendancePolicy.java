package com.vrevium.hris.att.entity;

import com.vrevium.hris.common.persistence.BaseTenantEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/**
 * Tenant-level attendance policy. Exactly one live policy exists per tenant.
 *
 * <p>The policy supplies the expected working window and the half-day/full-day
 * thresholds when the employee has no shift assignment, and always supplies
 * the thresholds used to classify a completed day. Weekly off days are the
 * fallback when no shift pattern is available.</p>
 */
@Entity
@Table(name = "att_policies", schema = "vrmhr_att")
public class AttendancePolicy extends BaseTenantEntity {

    public static final String DEFAULT_NAME = "Default Attendance Policy";
    public static final LocalTime DEFAULT_START = LocalTime.of(9, 0);
    public static final LocalTime DEFAULT_END = LocalTime.of(18, 0);
    public static final int DEFAULT_GRACE_MINUTES = 10;
    public static final int DEFAULT_EARLY_GRACE_MINUTES = 0;
    public static final int DEFAULT_HALF_DAY_MINUTES = 240;
    public static final int DEFAULT_FULL_DAY_MINUTES = 480;
    public static final List<Integer> DEFAULT_WEEKLY_OFF_DAYS = List.of(6, 7);
    public static final int DEFAULT_REGULARIZATION_DAYS = 30;
    public static final int DEFAULT_AUTO_ABSENT_WINDOW_HOURS = 48;

    @Id
    @Column(name = "attendance_policy_id", nullable = false, updatable = false)
    private UUID attendancePolicyId;

    @Column(name = "policy_name", nullable = false, length = 150)
    private String policyName;

    @Column(name = "standard_start_time", nullable = false)
    private LocalTime standardStartTime;

    @Column(name = "standard_end_time", nullable = false)
    private LocalTime standardEndTime;

    @Column(name = "grace_period_minutes", nullable = false)
    private int gracePeriodMinutes;

    @Column(name = "early_departure_grace_minutes", nullable = false)
    private int earlyDepartureGraceMinutes;

    @Column(name = "half_day_minimum_minutes", nullable = false)
    private int halfDayMinimumMinutes;

    @Column(name = "full_day_minimum_minutes", nullable = false)
    private int fullDayMinimumMinutes;

    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "weekly_off_days", nullable = false, columnDefinition = "integer[]")
    private List<Integer> weeklyOffDays;

    @Column(name = "max_regularization_days_back", nullable = false)
    private int maxRegularizationDaysBack;

    @Column(name = "auto_absent_window_hours", nullable = false)
    private int autoAbsentWindowHours;

    @Column(name = "description")
    private String description;

    protected AttendancePolicy() {
    }

    public AttendancePolicy(UUID tenantId, String policyName, UUID actorId) {
        this.attendancePolicyId = UUID.randomUUID();
        initializeCommon(tenantId, actorId);
        this.policyName = policyName;
        this.standardStartTime = DEFAULT_START;
        this.standardEndTime = DEFAULT_END;
        this.gracePeriodMinutes = DEFAULT_GRACE_MINUTES;
        this.earlyDepartureGraceMinutes = DEFAULT_EARLY_GRACE_MINUTES;
        this.halfDayMinimumMinutes = DEFAULT_HALF_DAY_MINUTES;
        this.fullDayMinimumMinutes = DEFAULT_FULL_DAY_MINUTES;
        this.weeklyOffDays = DEFAULT_WEEKLY_OFF_DAYS;
        this.maxRegularizationDaysBack = DEFAULT_REGULARIZATION_DAYS;
        this.autoAbsentWindowHours = DEFAULT_AUTO_ABSENT_WINDOW_HOURS;
    }

    public void update(
            String policyName,
            LocalTime standardStartTime,
            LocalTime standardEndTime,
            int gracePeriodMinutes,
            int earlyDepartureGraceMinutes,
            int halfDayMinimumMinutes,
            int fullDayMinimumMinutes,
            List<Integer> weeklyOffDays,
            int maxRegularizationDaysBack,
            String description,
            UUID actorId) {
        this.policyName = policyName;
        this.standardStartTime = standardStartTime;
        this.standardEndTime = standardEndTime;
        this.gracePeriodMinutes = gracePeriodMinutes;
        this.earlyDepartureGraceMinutes = earlyDepartureGraceMinutes;
        this.halfDayMinimumMinutes = halfDayMinimumMinutes;
        this.fullDayMinimumMinutes = fullDayMinimumMinutes;
        this.weeklyOffDays = weeklyOffDays;
        this.maxRegularizationDaysBack = maxRegularizationDaysBack;
        this.description = description;
        touch(actorId);
    }

    public UUID getAttendancePolicyId() {
        return attendancePolicyId;
    }

    public String getPolicyName() {
        return policyName;
    }

    public LocalTime getStandardStartTime() {
        return standardStartTime;
    }

    public LocalTime getStandardEndTime() {
        return standardEndTime;
    }

    public int getGracePeriodMinutes() {
        return gracePeriodMinutes;
    }

    public int getEarlyDepartureGraceMinutes() {
        return earlyDepartureGraceMinutes;
    }

    public int getHalfDayMinimumMinutes() {
        return halfDayMinimumMinutes;
    }

    public int getFullDayMinimumMinutes() {
        return fullDayMinimumMinutes;
    }

    public List<Integer> getWeeklyOffDays() {
        return weeklyOffDays;
    }

    public int getMaxRegularizationDaysBack() {
        return maxRegularizationDaysBack;
    }

    public int getAutoAbsentWindowHours() {
        return autoAbsentWindowHours;
    }

    public String getDescription() {
        return description;
    }
}

package com.vrevium.hris.att.entity;

import com.vrevium.hris.common.persistence.BaseTenantEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.LocalDate;
import java.util.UUID;

/**
 * Tenant or work-location holiday. A null work location means the holiday
 * applies to every location in the tenant.
 */
@Entity
@Table(name = "att_holidays", schema = "vrmhr_att")
public class AttendanceHoliday extends BaseTenantEntity {

    @Id
    @Column(name = "holiday_id", nullable = false, updatable = false)
    private UUID holidayId;

    @Column(name = "holiday_date", nullable = false)
    private LocalDate holidayDate;

    @Column(name = "holiday_name", nullable = false, length = 150)
    private String holidayName;

    @Column(name = "applicable_work_location_id")
    private UUID applicableWorkLocationId;

    @Column(name = "description")
    private String description;

    protected AttendanceHoliday() {
    }

    public AttendanceHoliday(
            UUID tenantId,
            LocalDate holidayDate,
            String holidayName,
            UUID applicableWorkLocationId,
            String description,
            UUID actorId) {
        this.holidayId = UUID.randomUUID();
        initializeCommon(tenantId, actorId);
        this.holidayDate = holidayDate;
        this.holidayName = holidayName;
        this.applicableWorkLocationId = applicableWorkLocationId;
        this.description = description;
    }

    public void update(
            LocalDate holidayDate,
            String holidayName,
            UUID applicableWorkLocationId,
            String description,
            UUID actorId) {
        this.holidayDate = holidayDate;
        this.holidayName = holidayName;
        this.applicableWorkLocationId = applicableWorkLocationId;
        this.description = description;
        touch(actorId);
    }

    public UUID getHolidayId() {
        return holidayId;
    }

    public LocalDate getHolidayDate() {
        return holidayDate;
    }

    public String getHolidayName() {
        return holidayName;
    }

    public UUID getApplicableWorkLocationId() {
        return applicableWorkLocationId;
    }

    public String getDescription() {
        return description;
    }
}

package com.vrevium.hris.common.holiday;

import java.time.LocalDate;
import java.util.Set;
import java.util.UUID;

/**
 * Cross-module holiday lookup contract.
 *
 * <p>The attendance module owns the holiday calendar (D-43). Leave consumes it
 * through this interface and never reads {@code vrmhr_att.att_holidays}
 * directly.</p>
 */
public interface HolidayProvider {

    /**
     * Returns holiday dates that apply to an employee's work location in the
     * inclusive range. A null work location matches tenant-wide holidays only.
     */
    Set<LocalDate> holidaysFor(
            UUID tenantId,
            UUID workLocationId,
            LocalDate from,
            LocalDate to);
}

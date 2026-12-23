package com.vrevium.hris.privacy.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * GAP-M10-05: configurable notification deadlines for breach incidents.
 * Defaults follow the DPDP operational schedule documented in
 * docs/OPERATIONS.md; legal/owner review can adjust them without a code
 * change (env vars BREACH_BOARD_NOTIFICATION_HOURS and
 * BREACH_DETAILED_REPORT_DAYS).
 */
@Component
@ConfigurationProperties(prefix = "app.privacy.breach")
public class BreachNotificationProperties {

    private int boardNotificationHours = 72;
    private int detailedReportDays = 30;

    public int getBoardNotificationHours() {
        return boardNotificationHours;
    }

    public void setBoardNotificationHours(int boardNotificationHours) {
        this.boardNotificationHours = boardNotificationHours;
    }

    public int getDetailedReportDays() {
        return detailedReportDays;
    }

    public void setDetailedReportDays(int detailedReportDays) {
        this.detailedReportDays = detailedReportDays;
    }
}

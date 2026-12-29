package com.vrevium.hris.billing;

import com.vrevium.hris.billing.BillingDtos.BillingConfigResponse;
import com.vrevium.hris.platform.service.PlatformSettingsService;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.Map;

/**
 * Reads the billing settings from the allow-listed platform settings and
 * decides whether live payments are enabled. Live payments stay disabled
 * until the owner confirms all billing settings.
 */
@Service
public class BillingSettingsService {

    private final PlatformSettingsService platformSettings;
    private final BillingProperties properties;
    private final boolean prodProfile;

    public BillingSettingsService(
            PlatformSettingsService platformSettings,
            BillingProperties properties,
            Environment environment) {
        this.platformSettings = platformSettings;
        this.properties = properties;
        this.prodProfile = Arrays.asList(environment.getActiveProfiles()).contains("prod");
    }

    public BillingSettings load() {
        Map<String, Object> values = platformSettings.getSettings().values();
        BigDecimal gstRate = decimal(values.get("billing.gst_rate_percent"), new BigDecimal("18"));
        String sac = text(values.get("billing.sac_code"));
        String legalName = text(values.get("billing.supplier_legal_name"));
        String address = text(values.get("billing.supplier_address"));
        String state = text(values.get("billing.supplier_state"));
        String gstin = text(values.get("billing.supplier_gstin")).toUpperCase();
        String prefix = text(values.get("billing.invoice_prefix"));
        boolean confirmed = Boolean.TRUE.equals(values.get("billing.settings_confirmed"));
        boolean supplierComplete = !legalName.isBlank() && !address.isBlank()
                && !state.isBlank() && !sac.isBlank();
        boolean live = confirmed && supplierComplete;
        // Test-mode keys enable Razorpay Checkout without settings_confirmed or
        // CA/supplier details. Test mode is refused in prod (startup guard and
        // this runtime guard).
        boolean testMode = properties.testModeConfigured() && !prodProfile;
        String gatewayMode;
        if (testMode) {
            gatewayMode = "RAZORPAY";
        } else if (properties.isSimulationEnabled() && !live && !prodProfile) {
            gatewayMode = "SIMULATED";
        } else {
            gatewayMode = "NONE";
        }
        boolean taxEnabled = !gstin.isBlank();
        return new BillingSettings(confirmed, live, supplierComplete, gstRate, sac,
                legalName, address, state, gstin, prefix.isBlank() ? "INV" : prefix,
                taxEnabled, gatewayMode, testMode);
    }

    public BillingConfigResponse config() {
        BillingSettings s = load();
        return new BillingConfigResponse(
                s.livePaymentsEnabled(),
                properties.razorpayConfigured(),
                properties.webhookConfigured(),
                s.gatewayMode(),
                properties.isSimulationEnabled(),
                s.testMode(),
                s.taxEnabled(),
                s.gstRatePercent(),
                s.sacCode(),
                s.supplierLegalName(),
                s.supplierAddress(),
                s.supplierState(),
                s.supplierGstin(),
                s.invoicePrefix(),
                s.settingsConfirmed());
    }

    private static String text(Object value) {
        return value == null ? "" : value.toString().trim();
    }

    private static BigDecimal decimal(Object value, BigDecimal fallback) {
        if (value instanceof Number number) {
            return new BigDecimal(number.toString());
        }
        try {
            return value == null ? fallback : new BigDecimal(value.toString().trim());
        } catch (RuntimeException ex) {
            return fallback;
        }
    }

    public record BillingSettings(
            boolean settingsConfirmed,
            boolean livePaymentsEnabled,
            boolean supplierComplete,
            BigDecimal gstRatePercent,
            String sacCode,
            String supplierLegalName,
            String supplierAddress,
            String supplierState,
            String supplierGstin,
            String invoicePrefix,
            boolean taxEnabled,
            String gatewayMode,
            boolean testMode) {

        public boolean supplierHasGstin() {
            return !supplierGstin.isBlank();
        }
    }
}

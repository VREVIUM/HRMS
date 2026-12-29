package com.vrevium.hris.billing;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

/**
 * Part A billing arithmetic. Money is integer paise everywhere. GST is
 * computed on the taxable value; CGST and SGST are split so their sum equals
 * the total tax exactly. All calendar boundaries use IST (Asia/Kolkata).
 */
public final class Pricing {

    public static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private Pricing() {
    }

    public static long toPaise(BigDecimal rupees) {
        if (rupees == null) {
            return 0L;
        }
        return rupees.movePointRight(2).setScale(0, RoundingMode.HALF_UP).longValueExact();
    }

    public static LocalDate todayIst(Instant now) {
        return now.atZone(IST).toLocalDate();
    }

    /** Indian financial year label for a date: 1 April to 31 March. */
    public static String financialYear(LocalDate date) {
        int startYear = date.getMonthValue() >= 4 ? date.getYear() : date.getYear() - 1;
        return startYear + "-" + String.format("%02d", (startYear + 1) % 100);
    }

    /** Four-digit FY token used in the 16-character serial, for example 2627. */
    public static String financialYearToken(LocalDate date) {
        int startYear = date.getMonthValue() >= 4 ? date.getYear() : date.getYear() - 1;
        return String.format("%02d%02d", startYear % 100, (startYear + 1) % 100);
    }

    /**
     * Serial format: prefix (max 4) + FY token (4) + 8-digit sequence = at most
     * 16 characters. Sequence is per document type and financial year.
     */
    public static String serial(String prefix, LocalDate date, long sequence) {
        String cleanPrefix = (prefix == null ? "" : prefix.trim().toUpperCase());
        if (cleanPrefix.isEmpty()) {
            cleanPrefix = "INV";
        }
        if (cleanPrefix.length() > 4) {
            cleanPrefix = cleanPrefix.substring(0, 4);
        }
        if (sequence < 1 || sequence > 99_999_999L) {
            throw new IllegalArgumentException("Serial sequence out of range");
        }
        String value = cleanPrefix + financialYearToken(date) + String.format("%08d", sequence);
        if (value.length() > 16) {
            throw new IllegalStateException("Serial exceeds 16 characters");
        }
        return value;
    }

    public static record TaxBreakup(
            long taxablePaise,
            int taxRateBp,
            long cgstPaise,
            long sgstPaise,
            long igstPaise,
            long totalPaise,
            boolean taxApplied,
            boolean interState) {

        public long totalTaxPaise() {
            return cgstPaise + sgstPaise + igstPaise;
        }
    }

    /**
     * @param supplierGstin blank/null means no tax is charged
     * @param ratePercent   GST rate percent (for example 18); ignored when no GSTIN
     */
    public static TaxBreakup tax(
            long taxablePaise,
            boolean supplierHasGstin,
            BigDecimal ratePercent,
            String supplierState,
            String recipientState) {
        if (taxablePaise < 0) {
            throw new IllegalArgumentException("Taxable amount cannot be negative");
        }
        if (!supplierHasGstin || ratePercent == null || ratePercent.signum() <= 0 || taxablePaise == 0) {
            return new TaxBreakup(taxablePaise, 0, 0, 0, 0, taxablePaise, false, false);
        }
        int rateBp = ratePercent.movePointRight(2).setScale(0, RoundingMode.HALF_UP).intValueExact();
        long taxAmount = BigDecimal.valueOf(taxablePaise)
                .multiply(BigDecimal.valueOf(rateBp))
                .divide(BigDecimal.valueOf(10_000), 0, RoundingMode.HALF_UP)
                .longValueExact();
        boolean interState = supplierState == null || recipientState == null
                ? true
                : !supplierState.trim().equalsIgnoreCase(recipientState.trim());
        long cgst = 0;
        long sgst = 0;
        long igst = 0;
        if (interState) {
            igst = taxAmount;
        } else {
            cgst = taxAmount / 2;
            sgst = taxAmount - cgst;
        }
        return new TaxBreakup(taxablePaise, rateBp, cgst, sgst, igst,
                taxablePaise + taxAmount, true, interState);
    }

    /** Pro-rata amount in paise for remainingDays out of fullDays, rounded half up. */
    public static long prorate(long fullPricePaise, long remainingDays, long fullDays) {
        if (fullDays <= 0 || remainingDays <= 0) {
            return 0L;
        }
        long days = Math.min(remainingDays, fullDays);
        return BigDecimal.valueOf(fullPricePaise)
                .multiply(BigDecimal.valueOf(days))
                .divide(BigDecimal.valueOf(fullDays), 0, RoundingMode.HALF_UP)
                .longValueExact();
    }

    public static long periodDays(LocalDate start, LocalDate end) {
        return Math.max(0, ChronoUnit.DAYS.between(start, end));
    }
}

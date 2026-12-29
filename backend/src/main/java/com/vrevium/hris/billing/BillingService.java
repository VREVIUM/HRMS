package com.vrevium.hris.billing;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.billing.BillingDtos.BillingConfigResponse;
import com.vrevium.hris.billing.BillingDtos.BillingProfileRequest;
import com.vrevium.hris.billing.BillingDtos.BillingProfileResponse;
import com.vrevium.hris.billing.BillingDtos.CreateOrderRequest;
import com.vrevium.hris.billing.BillingDtos.CreditNoteResponse;
import com.vrevium.hris.billing.BillingDtos.InvoiceResponse;
import com.vrevium.hris.billing.BillingDtos.OfflinePaymentRequest;
import com.vrevium.hris.billing.BillingDtos.OrderResponse;
import com.vrevium.hris.billing.BillingDtos.OverdueTenantResponse;
import com.vrevium.hris.billing.BillingDtos.PaymentResponse;
import com.vrevium.hris.billing.BillingDtos.PaymentResultResponse;
import com.vrevium.hris.billing.BillingDtos.QuoteRequest;
import com.vrevium.hris.billing.BillingDtos.QuoteResponse;
import com.vrevium.hris.billing.BillingDtos.ReconcileRequest;
import com.vrevium.hris.billing.BillingDtos.ReconcileResponse;
import com.vrevium.hris.billing.BillingDtos.RefundRequest;
import com.vrevium.hris.billing.BillingDtos.RefundResponse;
import com.vrevium.hris.billing.BillingDtos.VerifyPaymentRequest;
import com.vrevium.hris.billing.BillingDtos.WebhookResult;
import com.vrevium.hris.billing.BillingSettingsService.BillingSettings;
import com.vrevium.hris.billing.Pricing.TaxBreakup;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.platform.entity.SysSubscriptionPlan;
import com.vrevium.hris.platform.entity.TenantSubscription;
import com.vrevium.hris.platform.repository.SysSubscriptionPlanRepository;
import com.vrevium.hris.platform.repository.TenantSubscriptionRepository;
import com.vrevium.hris.platform.service.TenantSubscriptionService;
import com.vrevium.hris.tenant.PlatformAdminTransactionCallback;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.entity.Tenant;
import com.vrevium.hris.tenant.repository.TenantRepository;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Part A: prepaid tenant billing with Razorpay Checkout, offline bank
 * transfers, immutable GST invoices, credit notes, webhooks and reconciliation.
 * Every amount is set by the server in integer paise.
 */
@Service
public class BillingService {

    private static final List<String> LIVE_STATUSES = List.of(
            TenantSubscription.STATUS_TRIAL,
            TenantSubscription.STATUS_ACTIVE,
            TenantSubscription.STATUS_PAST_DUE);
    private static final BigDecimal ZERO = BigDecimal.ZERO;
    private static final UUID SYSTEM_ACTOR =
            UUID.fromString("00000000-0000-0000-0000-000000000000");
    private static final String GSTIN_PATTERN =
            "^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$";

    private final JdbcTemplate jdbc;
    private final JsonMapper objectMapper;
    private final BillingSettingsService settingsService;
    private final BillingProperties properties;
    private final RazorpayClient razorpay;
    private final TenantAwareTransactionCallback tenantTx;
    private final PlatformAdminTransactionCallback platformTx;
    private final AuditService auditService;
    private final TenantSubscriptionService subscriptionService;
    private final TenantSubscriptionRepository subscriptionRepository;
    private final SysSubscriptionPlanRepository planRepository;
    private final TenantRepository tenantRepository;

    public BillingService(
            JdbcTemplate jdbc,
            JsonMapper objectMapper,
            BillingSettingsService settingsService,
            BillingProperties properties,
            RazorpayClient razorpay,
            TenantAwareTransactionCallback tenantTx,
            PlatformAdminTransactionCallback platformTx,
            AuditService auditService,
            TenantSubscriptionService subscriptionService,
            TenantSubscriptionRepository subscriptionRepository,
            SysSubscriptionPlanRepository planRepository,
            TenantRepository tenantRepository) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.settingsService = settingsService;
        this.properties = properties;
        this.razorpay = razorpay;
        this.tenantTx = tenantTx;
        this.platformTx = platformTx;
        this.auditService = auditService;
        this.subscriptionService = subscriptionService;
        this.subscriptionRepository = subscriptionRepository;
        this.planRepository = planRepository;
        this.tenantRepository = tenantRepository;
    }

    public BillingConfigResponse getConfig() {
        return settingsService.config();
    }

    // ------------------------------------------------------------------
    // Tenant billing profile
    // ------------------------------------------------------------------

    public BillingProfileResponse getProfile(UUID tenantId) {
        return tenantTx.executeInTenant(tenantId, () -> loadProfile(tenantId));
    }

    public BillingProfileResponse updateProfile(
            UUID tenantId, BillingProfileRequest request, UUID actorId) {
        String legalName = request.legalName().trim();
        String address = request.address().trim();
        String state = request.state().trim();
        String gstin = request.gstin() == null || request.gstin().isBlank()
                ? null : request.gstin().trim().toUpperCase(Locale.ROOT);
        if (gstin != null && !gstin.matches(GSTIN_PATTERN)) {
            throw bad("GSTIN must be a valid 15-character GSTIN");
        }
        return tenantTx.executeInTenant(tenantId, () -> {
            Map<String, Object> existing = queryOne("""
                    SELECT billing_profile_id FROM vrmhr_billing.billing_profiles
                    WHERE tenant_id = ? AND is_deleted = FALSE FOR UPDATE
                    """, tenantId);
            if (existing == null) {
                jdbc.update("""
                        INSERT INTO vrmhr_billing.billing_profiles
                            (tenant_id, legal_name, address, state, gstin,
                             created_by, updated_by)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """, tenantId, legalName, address, state, gstin, actorId, actorId);
            } else {
                jdbc.update("""
                        UPDATE vrmhr_billing.billing_profiles
                        SET legal_name = ?, address = ?, state = ?, gstin = ?,
                            updated_by = ?, updated_at = CURRENT_TIMESTAMP,
                            row_version = row_version + 1
                        WHERE tenant_id = ? AND is_deleted = FALSE
                        """, legalName, address, state, gstin, actorId, tenantId);
            }
            Map<String, Object> meta = new LinkedHashMap<>();
            meta.put("state", state);
            meta.put("gstinProvided", gstin != null);
            audit(tenantId, actorId, "BILLING_PROFILE_UPDATED", tenantId, meta);
            return loadProfile(tenantId);
        });
    }

    private BillingProfileResponse loadProfile(UUID tenantId) {
        Map<String, Object> row = queryOne("""
                SELECT billing_profile_id, tenant_id, legal_name, address, state, gstin, updated_at
                FROM vrmhr_billing.billing_profiles
                WHERE tenant_id = ? AND is_deleted = FALSE
                """, tenantId);
        if (row == null) {
            return null;
        }
        return new BillingProfileResponse(
                uuid(row.get("billing_profile_id")),
                uuid(row.get("tenant_id")),
                str(row.get("legal_name")),
                str(row.get("address")),
                str(row.get("state")),
                str(row.get("gstin")),
                instant(row.get("updated_at")));
    }

    // ------------------------------------------------------------------
    // Quotes and orders
    // ------------------------------------------------------------------

    public QuoteResponse quote(UUID tenantId, QuoteRequest request) {
        return tenantTx.executeInTenant(tenantId,
                () -> toQuoteResponse(computeQuote(tenantId, request.planCode(), request.billingCycle())));
    }

    public OrderResponse createOrder(UUID tenantId, CreateOrderRequest request, UUID actorId) {
        return tenantTx.executeInTenant(tenantId, () -> {
            Quote quote = computeQuote(tenantId, request.planCode(), request.billingCycle());
            if (request.amountPaise() != null && request.amountPaise() != quote.totalPaise()) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "AMOUNT_MISMATCH",
                        "The amount sent does not match the server-calculated amount");
            }
            if (quote.downgradeScheduled()) {
                List<TenantSubscription> live = subscriptionRepository
                        .findLiveForUpdate(tenantId, LIVE_STATUSES);
                if (live.isEmpty()) {
                    throw new BusinessException(HttpStatus.CONFLICT, "SUBSCRIPTION_NOT_FOUND",
                            "No paid subscription is active to downgrade");
                }
                TenantSubscription subscription = live.get(0);
                subscription.schedulePlanChange(quote.planId(), quote.effectiveDate(), actorId);
                subscriptionRepository.saveAndFlush(subscription);
                Map<String, Object> meta = new LinkedHashMap<>();
                meta.put("tenantId", tenantId.toString());
                meta.put("planCode", quote.planCode());
                meta.put("effectiveDate", quote.effectiveDate().toString());
                audit(tenantId, actorId, "BILLING_PLAN_DOWNGRADE_SCHEDULED", tenantId, meta);
                return new OrderResponse(null, tenantId, quote.planCode(), quote.planName(),
                        quote.billingCycle(), "DOWNGRADE", quote.periodStart(), quote.periodEnd(),
                        quote.baseAmountPaise(), quote.prorationCreditPaise(), quote.taxablePaise(),
                        quote.taxRateBp(), quote.cgstPaise(), quote.sgstPaise(), quote.igstPaise(),
                        quote.totalPaise(), quote.taxApplied(), quote.currency(), "SCHEDULED",
                        "NONE", null, null, true, quote.effectiveDate(), Instant.now(), false);
            }
            String gateway = quote.settings().gatewayMode();
            if ("NONE".equals(gateway)) {
                if (quote.settings().livePaymentsEnabled()) {
                    throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "GATEWAY_NOT_CONFIGURED",
                            "Live payments are enabled but the payment gateway keys are not configured");
                }
                throw new BusinessException(HttpStatus.CONFLICT, "ONLINE_PAYMENT_UNAVAILABLE",
                        "Online payment is not available. Pay by bank transfer; the platform owner records the offline payment.");
            }
            if ("RAZORPAY".equals(gateway) && !properties.razorpayConfigured()) {
                throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "GATEWAY_NOT_CONFIGURED",
                        "Payment gateway keys are not configured");
            }
            UUID orderId = UUID.randomUUID();
            String gatewayOrderId = "order_" + orderId.toString().replace("-", "");
            boolean testMode = "RAZORPAY".equals(gateway) && properties.testModeConfigured();
            jdbc.update("""
                    INSERT INTO vrmhr_billing.billing_orders
                        (order_id, tenant_id, plan_id, plan_code, plan_name, billing_cycle,
                         order_kind, period_start, period_end, base_amount_paise,
                         proration_credit_paise, taxable_paise, tax_rate_bp, cgst_paise,
                         sgst_paise, igst_paise, total_paise, currency, place_of_supply_state,
                         tax_applied, order_status, gateway, gateway_order_id, test_mode,
                         created_by, updated_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING',
                            ?, ?, ?, ?, ?)
                    """, orderId, tenantId, quote.planId(), quote.planCode(), quote.planName(),
                    quote.billingCycle(), quote.orderKind(), quote.periodStart(), quote.periodEnd(),
                    quote.baseAmountPaise(), quote.prorationCreditPaise(), quote.taxablePaise(),
                    quote.taxRateBp(), quote.cgstPaise(), quote.sgstPaise(), quote.igstPaise(),
                    quote.totalPaise(), "INR", quote.recipientState(), quote.taxApplied(),
                    gateway, "RAZORPAY".equals(gateway) ? null : gatewayOrderId,
                    testMode, actorId, actorId);
            if ("RAZORPAY".equals(gateway)) {
                gatewayOrderId = razorpay.createOrder(orderId, quote.totalPaise(), quote.planCode());
                jdbc.update("""
                        UPDATE vrmhr_billing.billing_orders
                        SET gateway_order_id = ?, updated_at = CURRENT_TIMESTAMP,
                            row_version = row_version + 1
                        WHERE order_id = ?
                        """, gatewayOrderId, orderId);
            }
            Map<String, Object> meta = new LinkedHashMap<>();
            meta.put("tenantId", tenantId.toString());
            meta.put("orderId", orderId.toString());
            meta.put("planCode", quote.planCode());
            meta.put("totalPaise", quote.totalPaise());
            meta.put("gateway", gateway);
            audit(tenantId, actorId, "BILLING_ORDER_CREATED", orderId, meta);
            return new OrderResponse(orderId, tenantId, quote.planCode(), quote.planName(),
                    quote.billingCycle(), quote.orderKind(), quote.periodStart(), quote.periodEnd(),
                    quote.baseAmountPaise(), quote.prorationCreditPaise(), quote.taxablePaise(),
                    quote.taxRateBp(), quote.cgstPaise(), quote.sgstPaise(), quote.igstPaise(),
                    quote.totalPaise(), quote.taxApplied(), "INR", "PENDING", gateway,
                    gatewayOrderId, "RAZORPAY".equals(gateway) ? properties.getRazorpayKeyId() : null,
                    false, null, Instant.now(), testMode);
        });
    }

    private Quote computeQuote(UUID tenantId, String planCode, String billingCycleRaw) {
        String code = normalizeCode(planCode);
        String cycle = normalizeCycle(billingCycleRaw);
        SysSubscriptionPlan target = planRepository.findByCodeAndIsDeletedFalse(code)
                .orElseThrow(() -> bad("Unknown plan code"));
        if (!target.isActive() || !target.isPublicPlan()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "PLAN_NOT_AVAILABLE",
                    "This plan is not available for subscription");
        }
        if ("FREE".equalsIgnoreCase(code) || (target.getMonthlyPrice().signum() <= 0
                && target.getAnnualPrice().signum() <= 0)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "PLAN_NOT_SUBSCRIBEABLE",
                    "The Free plan is trial only and cannot be chosen after expiry");
        }
        BillingSettings settings = settingsService.load();
        BillingProfileResponse profile = loadProfile(tenantId);
        if (profile == null) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "BILLING_PROFILE_REQUIRED",
                    "Save the billing profile before choosing a paid plan");
        }
        if (profile.gstin() != null && !profile.gstin().matches(GSTIN_PATTERN)) {
            throw bad("The billing profile GSTIN is invalid");
        }
        LocalDate today = LocalDate.now(Pricing.IST);
        long targetPrice = Pricing.toPaise("ANNUAL".equals(cycle)
                ? target.getAnnualPrice() : target.getMonthlyPrice());
        long targetFullDays = Pricing.periodDays(today,
                "ANNUAL".equals(cycle) ? today.plusYears(1) : today.plusMonths(1));
        LocalDate periodStart = today;
        LocalDate periodEnd = "ANNUAL".equals(cycle) ? today.plusYears(1) : today.plusMonths(1);
        String orderKind = "NEW";
        long baseAmount = targetPrice;
        long credit = 0;
        boolean downgrade = false;
        LocalDate effectiveDate = null;

        TenantSubscription live = subscriptionRepository
                .findFirstByTenantIdAndSubscriptionStatusInAndIsDeletedFalseOrderByCreatedAtDesc(
                        tenantId, LIVE_STATUSES).orElse(null);
        if (live != null && TenantSubscription.STATUS_ACTIVE.equals(live.getSubscriptionStatus())
                && today.isBefore(live.getCurrentPeriodEnd())) {
            SysSubscriptionPlan currentPlan = planRepository.findById(live.getPlanId()).orElse(null);
            if (currentPlan != null && !currentPlan.getPlanId().equals(target.getPlanId())) {
                String currentCycle = live.getBillingCycle() == null ? "MONTHLY" : live.getBillingCycle();
                long currentPrice = Pricing.toPaise("ANNUAL".equals(currentCycle)
                        ? currentPlan.getAnnualPrice() : currentPlan.getMonthlyPrice());
                long currentFullDays = Math.max(1, Pricing.periodDays(
                        live.getCurrentPeriodStart(), live.getCurrentPeriodEnd()));
                BigDecimal targetDaily = BigDecimal.valueOf(targetPrice)
                        .divide(BigDecimal.valueOf(Math.max(1, targetFullDays)), 8, RoundingMode.HALF_UP);
                BigDecimal currentDaily = BigDecimal.valueOf(currentPrice)
                        .divide(BigDecimal.valueOf(currentFullDays), 8, RoundingMode.HALF_UP);
                if (targetDaily.compareTo(currentDaily) > 0) {
                    orderKind = "UPGRADE";
                    long remaining = Math.max(1, ChronoUnit.DAYS.between(today, live.getCurrentPeriodEnd()));
                    periodStart = today;
                    periodEnd = live.getCurrentPeriodEnd();
                    baseAmount = Pricing.prorate(targetPrice, remaining, targetFullDays);
                    credit = Math.min(baseAmount,
                            Pricing.prorate(currentPrice, remaining, currentFullDays));
                } else {
                    downgrade = true;
                    orderKind = "DOWNGRADE";
                    effectiveDate = live.getCurrentPeriodEnd();
                    baseAmount = 0;
                    credit = 0;
                }
            } else if (currentPlan != null) {
                orderKind = "RENEWAL";
                periodStart = live.getCurrentPeriodEnd();
                periodEnd = "ANNUAL".equals(cycle) ? periodStart.plusYears(1) : periodStart.plusMonths(1);
            }
        }
        long taxable = downgrade ? 0 : Math.max(0, baseAmount - credit);
        TaxBreakup tax = Pricing.tax(
                taxable,
                settings.supplierHasGstin(),
                settings.gstRatePercent(),
                settings.supplierState(),
                profile.state());
        String documentTitle = tax.taxApplied() ? "Tax Invoice" : "Invoice";
        return new Quote(
                target.getPlanId(), target.getCode(), target.getName(), cycle, orderKind,
                downgrade, effectiveDate, periodStart, periodEnd, baseAmount, credit,
                tax.taxablePaise(), tax.taxRateBp(), tax.cgstPaise(), tax.sgstPaise(),
                tax.igstPaise(), tax.totalPaise(), tax.taxApplied(), tax.interState(),
                documentTitle, "INR", profile.state(), settings, target);
    }

    private QuoteResponse toQuoteResponse(Quote q) {
        return new QuoteResponse(
                q.planCode(), q.planName(), q.billingCycle(), q.orderKind(),
                q.downgradeScheduled(), q.effectiveDate(), q.periodStart(), q.periodEnd(),
                q.baseAmountPaise(), q.prorationCreditPaise(), q.taxablePaise(), q.taxRateBp(),
                q.cgstPaise(), q.sgstPaise(), q.igstPaise(), q.totalPaise(), q.taxApplied(),
                q.interState(), q.documentTitle(), q.currency(),
                q.settings().livePaymentsEnabled(), properties.razorpayConfigured(),
                q.settings().gatewayMode(), q.settings().testMode());
    }

    // ------------------------------------------------------------------
    // Payment verification and webhooks
    // ------------------------------------------------------------------

    public PaymentResultResponse simulatePayment(UUID tenantId, UUID orderId, UUID actorId) {
        if (!properties.isSimulationEnabled()) {
            throw new BusinessException(HttpStatus.FORBIDDEN, "SIMULATION_DISABLED",
                    "Simulated payments are disabled. Pay by bank transfer or use Razorpay test keys.");
        }
        return tenantTx.executeInTenant(tenantId, () -> {
            Map<String, Object> order = lockOrder(orderId);
            requireOrderTenant(order, tenantId);
            BillingSettings settings = settingsService.load();
            if (settings.livePaymentsEnabled()) {
                throw new BusinessException(HttpStatus.FORBIDDEN, "LIVE_PAYMENTS_ENABLED",
                        "Simulated payments are disabled while live payments are enabled");
            }
            if (!"SIMULATED".equals(str(order.get("gateway")))) {
                throw new BusinessException(HttpStatus.CONFLICT, "GATEWAY_MISMATCH",
                        "This order is not a simulated order");
            }
            String paymentId = "pay_sim_" + UUID.randomUUID().toString().replace("-", "");
            String signature = hmacHex(order.get("gateway_order_id") + "|" + paymentId,
                    properties.getSimulatedSecret());
            return completePayment(order, paymentId, "SIMULATED", actorId, signature, false);
        });
    }

    public PaymentResultResponse verifyPayment(
            UUID tenantId, UUID orderId, VerifyPaymentRequest request, UUID actorId) {
        return tenantTx.executeInTenant(tenantId, () -> {
            Map<String, Object> order = lockOrder(orderId);
            requireOrderTenant(order, tenantId);
            String gateway = str(order.get("gateway"));
            String gatewayOrderId = str(order.get("gateway_order_id"));
            if ("SIMULATED".equals(gateway) && !properties.isSimulationEnabled()) {
                throw new BusinessException(HttpStatus.FORBIDDEN, "SIMULATION_DISABLED",
                        "Simulated payments are disabled. Pay by bank transfer or use Razorpay test keys.");
            }
            if (request.razorpayOrderId() != null && !request.razorpayOrderId().isBlank()
                    && !request.razorpayOrderId().equals(gatewayOrderId)) {
                failPayment(tenantId, orderId, "ORDER_ID_MISMATCH");
                throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_SIGNATURE",
                        "The payment signature does not match this order");
            }
            String secret;
            if ("SIMULATED".equals(gateway)) {
                secret = properties.getSimulatedSecret();
                if (secret == null || secret.isBlank()) {
                    throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE,
                            "SIMULATION_SECRET_MISSING",
                            "The simulated payment secret is not configured");
                }
            } else {
                if (!properties.razorpayConfigured()) {
                    throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "GATEWAY_NOT_CONFIGURED",
                            "Payment gateway keys are not configured");
                }
                secret = properties.getRazorpayKeySecret();
            }
            String expected = hmacHex(gatewayOrderId + "|" + request.razorpayPaymentId(), secret);
            if (!constantTimeEquals(expected, request.razorpaySignature())) {
                failPayment(tenantId, orderId, "INVALID_SIGNATURE");
                throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_SIGNATURE",
                        "The payment signature does not match this order");
            }
            if ("RAZORPAY".equals(gateway)) {
                Map<String, Object> remote = razorpay.fetchPayment(request.razorpayPaymentId());
                if (!gatewayOrderId.equals(str(remote.get("order_id")))
                        || !"captured".equalsIgnoreCase(str(remote.get("status")))
                        || RazorpayClient.asPaise(remote.get("amount")) != longValue(order.get("total_paise"))) {
                    failPayment(tenantId, orderId, "GATEWAY_VERIFICATION_FAILED");
                    throw new BusinessException(HttpStatus.BAD_REQUEST, "PAYMENT_VERIFICATION_FAILED",
                            "The gateway payment does not match this order");
                }
            }
            return completePayment(order, request.razorpayPaymentId(), gateway, actorId,
                    request.razorpaySignature(), false);
        });
    }

    public WebhookResult handleWebhook(byte[] rawBody, String signature, String headerEventId) {
        if (!properties.webhookConfigured()) {
            throw new BusinessException(HttpStatus.SERVICE_UNAVAILABLE, "WEBHOOK_NOT_CONFIGURED",
                    "The payment webhook secret is not configured");
        }
        String expected = hmacHex(rawBody, properties.getRazorpayWebhookSecret());
        if (signature == null || !constantTimeEquals(expected, signature)) {
            platformTx.execute(() -> {
                auditService.recordPlatformSystemEvent("BILLING_WEBHOOK_REJECTED", "BILLING_WEBHOOK",
                        null, Map.of("reason", "INVALID_SIGNATURE"));
                return null;
            });
            throw new BusinessException(HttpStatus.BAD_REQUEST, "INVALID_SIGNATURE",
                    "The webhook signature is invalid");
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(new String(rawBody, StandardCharsets.UTF_8));
        } catch (RuntimeException ex) {
            throw bad("Webhook body is not valid JSON");
        }
        String eventId = root.hasNonNull("id") ? root.get("id").asString() : headerEventId;
        if (eventId == null || eventId.isBlank()) {
            eventId = "evt_" + sha256Hex(rawBody);
        }
        final String stableEventId = eventId.length() > 120 ? eventId.substring(0, 120) : eventId;
        String eventType = root.hasNonNull("event") ? root.get("event").asString() : "unknown";
        String payloadHash = sha256Hex(rawBody);

        return platformTx.execute(() -> {
            int inserted = jdbc.update("""
                    INSERT INTO vrmhr_sys.billing_webhook_events
                        (event_id, gateway, event_type, payload_sha256, process_status)
                    VALUES (?, 'RAZORPAY', ?, ?, 'IGNORED')
                    ON CONFLICT (gateway, event_id) DO NOTHING
                    """, stableEventId, eventType, payloadHash);
            if (inserted == 0) {
                return new WebhookResult("DUPLICATE", eventType, null);
            }
            // Only these events are processed: payment.captured and order.paid
            // activate the order once; payment.failed records a failure audit.
            // All other Razorpay events are recorded and ignored.
            boolean captureEvent = "payment.captured".equals(eventType)
                    || "order.paid".equals(eventType);
            boolean failedEvent = "payment.failed".equals(eventType);
            if (!captureEvent && !failedEvent) {
                markEvent(stableEventId, "IGNORED", "Unsupported event type");
                return new WebhookResult("IGNORED", eventType, null);
            }
            JsonNode payment = root.path("payload").path("payment").path("entity");
            JsonNode orderEntity = root.path("payload").path("order").path("entity");
            String paymentId = textOrNull(payment.path("id"));
            String gatewayOrderId;
            long amount;
            if ("order.paid".equals(eventType)) {
                gatewayOrderId = textOrNull(orderEntity.path("id"));
                if (gatewayOrderId == null) {
                    gatewayOrderId = textOrNull(payment.path("order_id"));
                }
                if (paymentId == null) {
                    if (gatewayOrderId == null) {
                        markEvent(stableEventId, "IGNORED", "Missing order id");
                        return new WebhookResult("IGNORED", eventType, null);
                    }
                    paymentId = "orderpaid_" + sha256Hex(
                            gatewayOrderId.getBytes(StandardCharsets.UTF_8)).substring(0, 32);
                }
                amount = payment.has("amount") ? payment.get("amount").asLong()
                        : (orderEntity.has("amount") ? orderEntity.get("amount").asLong() : -1L);
            } else {
                gatewayOrderId = textOrNull(payment.path("order_id"));
                amount = payment.has("amount") ? payment.get("amount").asLong() : -1L;
            }
            if (gatewayOrderId == null || paymentId == null) {
                markEvent(stableEventId, "IGNORED", "Missing payment or order id");
                return new WebhookResult("IGNORED", eventType, null);
            }
            final String eventPaymentId = paymentId;
            final String eventGatewayOrderId = gatewayOrderId;
            final long eventAmount = amount;
            Map<String, Object> orderRow = queryOne("""
                    SELECT tenant_id FROM vrmhr_billing.billing_orders
                    WHERE gateway_order_id = ? AND is_deleted = FALSE
                    """, eventGatewayOrderId);
            if (orderRow == null) {
                // Out-of-order or unknown order: acknowledge so the gateway does
                // not retry forever; reconciliation can recover it later.
                jdbc.update("""
                        UPDATE vrmhr_sys.billing_webhook_events
                        SET process_status = 'IGNORED', error_message = 'Unknown order',
                            processed_at = CURRENT_TIMESTAMP
                        WHERE gateway = 'RAZORPAY' AND event_id = ?
                        """, stableEventId);
                return new WebhookResult("IGNORED", eventType, null);
            }
            UUID tenantId = uuid(orderRow.get("tenant_id"));
            try {
                return tenantTx.executeInTenant(tenantId, () -> {
                    Map<String, Object> order = queryOne("""
                            SELECT * FROM vrmhr_billing.billing_orders
                            WHERE gateway_order_id = ? AND is_deleted = FALSE FOR UPDATE
                            """, eventGatewayOrderId);
                    UUID orderId = uuid(order.get("order_id"));
                    String orderStatus = str(order.get("order_status"));
                    if ("PAID".equals(orderStatus)) {
                        // Covers duplicate capture events and out-of-order
                        // failure/capture events arriving after payment.
                        markEvent(stableEventId, "IGNORED", "Order already paid");
                        return new WebhookResult("IGNORED", eventType, orderId);
                    }
                    if (failedEvent) {
                        Map<String, Object> meta = new LinkedHashMap<>();
                        meta.put("orderId", orderId.toString());
                        meta.put("gatewayPaymentId", eventPaymentId);
                        audit(tenantId, SYSTEM_ACTOR, "BILLING_PAYMENT_FAILED", orderId, meta);
                        markEvent(stableEventId, "IGNORED", "Payment failed event");
                        return new WebhookResult("IGNORED", eventType, orderId);
                    }
                    if (!"PENDING".equals(orderStatus)) {
                        markEvent(stableEventId, "IGNORED", "Order not payable");
                        return new WebhookResult("IGNORED", eventType, orderId);
                    }
                    if (eventAmount != longValue(order.get("total_paise"))) {
                        failPayment(tenantId, orderId, "WEBHOOK_AMOUNT_MISMATCH");
                        markEvent(stableEventId, "FAILED", "Amount mismatch");
                        return new WebhookResult("FAILED", eventType, orderId);
                    }
                    completePayment(order, eventPaymentId, "RAZORPAY", SYSTEM_ACTOR, null, false);
                    markEvent(stableEventId, "PROCESSED", null);
                    return new WebhookResult("PROCESSED", eventType, orderId);
                });
            } catch (RuntimeException ex) {
                markEvent(stableEventId, "FAILED", ex.getClass().getSimpleName());
                throw ex;
            }
        });
    }

    private void markEvent(String eventId, String status, String error) {
        jdbc.update("""
                UPDATE vrmhr_sys.billing_webhook_events
                SET process_status = ?, error_message = ?, processed_at = CURRENT_TIMESTAMP
                WHERE gateway = 'RAZORPAY' AND event_id = ?
                """, status, error == null ? null : error.substring(0, Math.min(500, error.length())),
                eventId);
    }

    private void failPayment(UUID tenantId, UUID orderId, String reason) {
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("orderId", orderId.toString());
        meta.put("reason", reason);
        audit(tenantId, SYSTEM_ACTOR, "BILLING_PAYMENT_FAILED", orderId, meta);
    }

    private PaymentResultResponse completePayment(
            Map<String, Object> order,
            String gatewayPaymentId,
            String gateway,
            UUID actorId,
            String signature,
            boolean reconciled) {
        UUID tenantId = uuid(order.get("tenant_id"));
        UUID orderId = uuid(order.get("order_id"));
        String orderStatus = str(order.get("order_status"));
        if ("PAID".equals(orderStatus)) {
            Map<String, Object> paymentRow = queryOne("""
                    SELECT * FROM vrmhr_billing.billing_payments
                    WHERE order_id = ? AND payment_status <> 'FAILED' AND is_deleted = FALSE
                    """, orderId);
            Map<String, Object> invoiceRow = queryOne("""
                    SELECT * FROM vrmhr_billing.billing_invoices WHERE order_id = ?
                    """, orderId);
            return new PaymentResultResponse(
                    mapPayment(paymentRow), mapInvoice(invoiceRow), false,
                    "ACTIVE", str(order.get("plan_code")));
        }
        if (!"PENDING".equals(orderStatus)) {
            throw new BusinessException(HttpStatus.CONFLICT, "ORDER_NOT_PAYABLE",
                    "This order is not payable");
        }
        long totalPaise = longValue(order.get("total_paise"));
        UUID paymentId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO vrmhr_billing.billing_payments
                    (payment_id, tenant_id, order_id, amount_paise, tds_paise, gross_paise,
                     currency, payment_status, gateway, gateway_payment_id, paid_at,
                     created_by, updated_by)
                VALUES (?, ?, ?, ?, 0, ?, ?, 'CAPTURED', ?, ?, CURRENT_TIMESTAMP, ?, ?)
                """, paymentId, tenantId, orderId, totalPaise, totalPaise,
                str(order.get("currency")), gateway, gatewayPaymentId, actorId, actorId);
        jdbc.update("""
                UPDATE vrmhr_billing.billing_orders
                SET order_status = 'PAID', updated_by = ?, updated_at = CURRENT_TIMESTAMP,
                    row_version = row_version + 1
                WHERE order_id = ?
                """, actorId, orderId);
        Map<String, Object> paymentRow = queryOne("""
                SELECT * FROM vrmhr_billing.billing_payments WHERE payment_id = ?
                """, paymentId);
        Map<String, Object> invoiceRow = issueInvoice(order, paymentId, actorId);
        activateSubscription(order, actorId, gatewayPaymentId, gateway, reconciled);
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("tenantId", tenantId.toString());
        meta.put("orderId", orderId.toString());
        meta.put("paymentId", paymentId.toString());
        meta.put("amountPaise", totalPaise);
        meta.put("gateway", gateway);
        if (gatewayPaymentId != null) {
            meta.put("gatewayPaymentId", gatewayPaymentId);
        }
        audit(tenantId, actorId, "BILLING_PAYMENT_CAPTURED", paymentId, meta);
        Map<String, Object> invoiceMeta = new LinkedHashMap<>();
        invoiceMeta.put("tenantId", tenantId.toString());
        invoiceMeta.put("invoiceId", uuid(invoiceRow.get("invoice_id")).toString());
        invoiceMeta.put("invoiceNumber", str(invoiceRow.get("invoice_number")));
        invoiceMeta.put("totalPaise", longValue(invoiceRow.get("total_paise")));
        invoiceMeta.put("documentTitle", str(invoiceRow.get("document_title")));
        audit(tenantId, actorId, "BILLING_INVOICE_ISSUED",
                uuid(invoiceRow.get("invoice_id")), invoiceMeta);
        return new PaymentResultResponse(
                mapPayment(paymentRow), mapInvoice(invoiceRow), true, "ACTIVE",
                str(order.get("plan_code")));
    }

    private Map<String, Object> issueInvoice(
            Map<String, Object> order, UUID paymentId, UUID actorId) {
        UUID tenantId = uuid(order.get("tenant_id"));
        UUID orderId = uuid(order.get("order_id"));
        BillingSettings settings = settingsService.load();
        Map<String, Object> profile = queryOne("""
                SELECT legal_name, address, state, gstin FROM vrmhr_billing.billing_profiles
                WHERE tenant_id = ? AND is_deleted = FALSE
                """, tenantId);
        if (profile == null) {
            throw new BusinessException(HttpStatus.CONFLICT, "BILLING_PROFILE_REQUIRED",
                    "The tenant billing profile is missing");
        }
        LocalDate invoiceDate = LocalDate.now(Pricing.IST);
        String fy = Pricing.financialYear(invoiceDate);
        boolean testMode = Boolean.TRUE.equals(order.get("test_mode"));
        String prefix = testMode ? "TEST" : settings.invoicePrefix();
        long serial = nextSerial(testMode ? "TEST_INVOICE" : "INVOICE", fy, prefix);
        String invoiceNumber = Pricing.serial(prefix, invoiceDate, serial);
        boolean taxApplied = Boolean.TRUE.equals(order.get("tax_applied"));
        String documentTitle = testMode
                ? (taxApplied ? "TEST Tax Invoice" : "TEST Invoice")
                : (taxApplied ? "Tax Invoice" : "Invoice");
        UUID invoiceId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO vrmhr_billing.billing_invoices
                    (invoice_id, tenant_id, order_id, payment_id, invoice_number, financial_year,
                     document_title, invoice_date, supplier_legal_name, supplier_address,
                     supplier_state, supplier_gstin, recipient_legal_name, recipient_address,
                     recipient_state, recipient_gstin, place_of_supply_state, sac_code,
                     plan_code, plan_name, billing_cycle, period_start, period_end,
                     base_amount_paise, proration_credit_paise, taxable_paise, tax_rate_bp,
                     cgst_paise, sgst_paise, igst_paise, total_paise, currency, tax_applied,
                     test_mode, authorised_signatory, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, invoiceId, tenantId, orderId, paymentId, invoiceNumber, fy,
                documentTitle, invoiceDate, settings.supplierLegalName(), settings.supplierAddress(),
                settings.supplierState(),
                settings.supplierHasGstin() ? settings.supplierGstin() : null,
                str(profile.get("legal_name")), str(profile.get("address")),
                str(profile.get("state")), profile.get("gstin") == null ? null : str(profile.get("gstin")),
                str(order.get("place_of_supply_state")),
                settings.sacCode().isBlank() ? null : settings.sacCode(),
                str(order.get("plan_code")), str(order.get("plan_name")),
                str(order.get("billing_cycle")), order.get("period_start"), order.get("period_end"),
                longValue(order.get("base_amount_paise")), longValue(order.get("proration_credit_paise")),
                longValue(order.get("taxable_paise")), (int) longValue(order.get("tax_rate_bp")),
                longValue(order.get("cgst_paise")), longValue(order.get("sgst_paise")),
                longValue(order.get("igst_paise")), longValue(order.get("total_paise")),
                str(order.get("currency")), taxApplied, testMode, "Authorised Signatory", actorId);
        return queryOne("SELECT * FROM vrmhr_billing.billing_invoices WHERE invoice_id = ?", invoiceId);
    }

    private long nextSerial(String docType, String financialYear, String prefix) {
        jdbc.update("""
                INSERT INTO vrmhr_sys.billing_document_sequences
                    (doc_type, financial_year, prefix)
                VALUES (?, ?, ?)
                ON CONFLICT (doc_type, financial_year) DO NOTHING
                """, docType, financialYear, prefix);
        Map<String, Object> row = jdbc.queryForMap("""
                SELECT next_serial FROM vrmhr_sys.billing_document_sequences
                WHERE doc_type = ? AND financial_year = ? FOR UPDATE
                """, docType, financialYear);
        long serial = ((Number) row.get("next_serial")).longValue();
        jdbc.update("""
                UPDATE vrmhr_sys.billing_document_sequences
                SET next_serial = ?, updated_at = CURRENT_TIMESTAMP
                WHERE doc_type = ? AND financial_year = ?
                """, serial + 1, docType, financialYear);
        return serial;
    }

    private void activateSubscription(
            Map<String, Object> order, UUID actorId, String gatewayPaymentId,
            String gateway, boolean reconciled) {
        UUID tenantId = uuid(order.get("tenant_id"));
        UUID planId = uuid(order.get("plan_id"));
        String planCode = str(order.get("plan_code"));
        String planName = str(order.get("plan_name"));
        String cycle = str(order.get("billing_cycle"));
        LocalDate periodStart = date(order.get("period_start"));
        LocalDate periodEnd = date(order.get("period_end"));
        String kind = str(order.get("order_kind"));
        List<TenantSubscription> live = subscriptionRepository
                .findLiveForUpdate(tenantId, LIVE_STATUSES);
        String previousStatus = null;
        UUID previousPlanId = null;
        String previousPlanCode = null;
        boolean testMode = Boolean.TRUE.equals(order.get("test_mode"));
        TenantSubscription subscription;
        if (live.isEmpty()) {
            subscription = new TenantSubscription(tenantId, planId, TenantSubscription.STATUS_ACTIVE,
                    periodStart, periodEnd, null, actorId);
            subscription.setBillingCycle(cycle);
            subscription.setTestMode(testMode);
            subscriptionRepository.saveAndFlush(subscription);
        } else {
            subscription = live.get(0);
            previousStatus = subscription.getSubscriptionStatus();
            SysSubscriptionPlan previousPlan = planRepository
                    .findById(subscription.getPlanId()).orElse(null);
            if (previousPlan != null) {
                previousPlanId = previousPlan.getPlanId();
                previousPlanCode = previousPlan.getCode();
            }
            subscription.markActive(planId, periodStart, periodEnd, actorId);
            subscription.setBillingCycle(cycle);
            subscription.setTestMode(testMode);
            subscriptionRepository.saveAndFlush(subscription);
        }
        subscriptionService.syncUsage(tenantId, planId, actorId);
        String reason = "UPGRADE".equals(kind) ? "Pro-rata plan upgrade paid"
                : "OFFLINE".equals(gateway) ? "Offline bank transfer"
                : "RENEWAL".equals(kind) ? "Plan renewal paid" : "Paid plan activated";
        jdbc.update("""
                INSERT INTO vrmhr_tenant.tenant_subscription_history
                    (history_id, tenant_id, subscription_id, from_plan_id, from_plan_code,
                     from_status, to_plan_id, to_plan_code, to_status, change_type,
                     reason, effective_date, changed_by)
                VALUES (gen_random_uuid(), ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)
                """, tenantId, subscription.getSubscriptionId(), previousPlanId, previousPlanCode,
                previousStatus, planId, planCode,
                previousPlanId == null ? "ASSIGNMENT" : "PLAN_CHANGE",
                reason, periodStart, actorId);
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("tenantId", tenantId.toString());
        meta.put("subscriptionId", subscription.getSubscriptionId().toString());
        meta.put("planCode", planCode);
        meta.put("billingCycle", cycle);
        meta.put("periodStart", periodStart.toString());
        meta.put("periodEnd", periodEnd.toString());
        meta.put("gateway", gateway);
        if (gatewayPaymentId != null) {
            meta.put("gatewayPaymentId", gatewayPaymentId);
        }
        if (reconciled) {
            meta.put("reconciled", true);
        }
        audit(tenantId, actorId, "SUBSCRIPTION_ACTIVATED", tenantId, meta);
        notifyAdmins(tenantId, "SUBSCRIPTION_ACTIVATED", "Subscription activated",
                "Your " + planName + " plan is active until " + periodEnd + ".",
                "/dashboard/settings/subscription");
    }

    // ------------------------------------------------------------------
    // Platform: offline payments, refunds, lists, GST register, reconcile
    // ------------------------------------------------------------------

    public PaymentResultResponse recordOfflinePayment(OfflinePaymentRequest request, UUID actorId) {
        return platformTx.execute(() -> {
            requireTenant(request.tenantId());
            return tenantTx.executeInTenant(request.tenantId(), () -> {
                String code = normalizeCode(request.planCode());
                String cycle = normalizeCycle(request.billingCycle());
                SysSubscriptionPlan plan = planRepository.findByCodeAndIsDeletedFalse(code)
                        .orElseThrow(() -> bad("Unknown plan code"));
                if (!plan.isActive() || "FREE".equalsIgnoreCase(code)
                        || (plan.getMonthlyPrice().signum() <= 0 && plan.getAnnualPrice().signum() <= 0)) {
                    throw new BusinessException(HttpStatus.BAD_REQUEST, "PLAN_NOT_AVAILABLE",
                            "This plan is not available for paid billing");
                }
                BillingSettings settings = settingsService.load();
                BillingProfileResponse profile = loadProfile(request.tenantId());
                if (profile == null) {
                    throw new BusinessException(HttpStatus.BAD_REQUEST, "BILLING_PROFILE_REQUIRED",
                            "Save the tenant billing profile first");
                }
                LocalDate today = LocalDate.now(Pricing.IST);
                LocalDate periodStart = today;
                LocalDate periodEnd = "ANNUAL".equals(cycle) ? today.plusYears(1) : today.plusMonths(1);
                TenantSubscription live = subscriptionRepository
                        .findFirstByTenantIdAndSubscriptionStatusInAndIsDeletedFalseOrderByCreatedAtDesc(
                                request.tenantId(), LIVE_STATUSES).orElse(null);
                if (live != null && TenantSubscription.STATUS_ACTIVE.equals(live.getSubscriptionStatus())
                        && live.getPlanId().equals(plan.getPlanId())
                        && today.isBefore(live.getCurrentPeriodEnd())) {
                    periodStart = live.getCurrentPeriodEnd();
                    periodEnd = "ANNUAL".equals(cycle)
                            ? periodStart.plusYears(1) : periodStart.plusMonths(1);
                }
                long baseAmount = Pricing.toPaise("ANNUAL".equals(cycle)
                        ? plan.getAnnualPrice() : plan.getMonthlyPrice());
                TaxBreakup tax = Pricing.tax(baseAmount, settings.supplierHasGstin(),
                        settings.gstRatePercent(), settings.supplierState(), profile.state());
                long gross = tax.totalPaise();
                long tds = request.tdsPaise() == null ? 0 : request.tdsPaise();
                if (tds < 0 || tds > gross) {
                    throw bad("TDS cannot be negative or greater than the invoice total");
                }
                long expectedNet = gross - tds;
                if (request.amountPaise() != null && request.amountPaise() != expectedNet) {
                    throw new BusinessException(HttpStatus.BAD_REQUEST, "AMOUNT_MISMATCH",
                            "The recorded amount plus TDS does not match the server-calculated total");
                }
                UUID orderId = UUID.randomUUID();
                jdbc.update("""
                        INSERT INTO vrmhr_billing.billing_orders
                            (order_id, tenant_id, plan_id, plan_code, plan_name, billing_cycle,
                             order_kind, period_start, period_end, base_amount_paise,
                             proration_credit_paise, taxable_paise, tax_rate_bp, cgst_paise,
                             sgst_paise, igst_paise, total_paise, currency, place_of_supply_state,
                             tax_applied, order_status, gateway, gateway_order_id, created_by, updated_by)
                        VALUES (?, ?, ?, ?, ?, ?, 'OFFLINE', ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, 'INR',
                                ?, ?, 'PAID', 'OFFLINE', NULL, ?, ?)
                        """, orderId, request.tenantId(), plan.getPlanId(), plan.getCode(),
                        plan.getName(), cycle, periodStart, periodEnd, baseAmount,
                        tax.taxablePaise(), tax.taxRateBp(), tax.cgstPaise(), tax.sgstPaise(),
                        tax.igstPaise(), gross, profile.state(), tax.taxApplied(), actorId, actorId);
                Map<String, Object> order = lockOrder(orderId);
                UUID paymentId = UUID.randomUUID();
                jdbc.update("""
                        INSERT INTO vrmhr_billing.billing_payments
                            (payment_id, tenant_id, order_id, amount_paise, tds_paise, gross_paise,
                             currency, payment_status, gateway, payment_reference, payment_date,
                             paid_at, notes, created_by, updated_by)
                        VALUES (?, ?, ?, ?, ?, ?, 'INR', 'CAPTURED', 'OFFLINE', ?, ?, CURRENT_TIMESTAMP,
                                ?, ?, ?)
                        """, paymentId, request.tenantId(), orderId, expectedNet, tds, gross,
                        request.reference().trim(), request.paidOn(), request.notes(),
                        actorId, actorId);
                Map<String, Object> invoiceRow = issueInvoice(order, paymentId, actorId);
                activateSubscription(order, actorId, null, "OFFLINE", false);
                Map<String, Object> meta = new LinkedHashMap<>();
                meta.put("tenantId", request.tenantId().toString());
                meta.put("orderId", orderId.toString());
                meta.put("paymentId", paymentId.toString());
                meta.put("planCode", plan.getCode());
                meta.put("reference", request.reference().trim());
                meta.put("paidOn", request.paidOn().toString());
                meta.put("amountPaise", expectedNet);
                meta.put("tdsPaise", tds);
                meta.put("grossPaise", gross);
                audit(request.tenantId(), actorId, "BILLING_OFFLINE_PAYMENT_RECORDED", paymentId, meta);
                Map<String, Object> invoiceMeta = new LinkedHashMap<>();
                invoiceMeta.put("tenantId", request.tenantId().toString());
                invoiceMeta.put("invoiceId", uuid(invoiceRow.get("invoice_id")).toString());
                invoiceMeta.put("invoiceNumber", str(invoiceRow.get("invoice_number")));
                invoiceMeta.put("totalPaise", longValue(invoiceRow.get("total_paise")));
                audit(request.tenantId(), actorId, "BILLING_INVOICE_ISSUED",
                        uuid(invoiceRow.get("invoice_id")), invoiceMeta);
                return new PaymentResultResponse(
                        mapPayment(queryOne("SELECT * FROM vrmhr_billing.billing_payments WHERE payment_id = ?",
                                paymentId)),
                        mapInvoice(invoiceRow), true, "ACTIVE", plan.getCode());
            });
        });
    }

    public RefundResponse refund(RefundRequest request, UUID actorId) {
        return platformTx.execute(() -> {
            Map<String, Object> paymentLookup = queryOne("""
                    SELECT p.tenant_id, i.invoice_id, p.gateway, p.gateway_payment_id,
                           p.payment_status
                    FROM vrmhr_billing.billing_payments p
                    JOIN vrmhr_billing.billing_invoices i ON i.payment_id = p.payment_id
                    WHERE p.payment_id = ? AND p.is_deleted = FALSE
                    """, request.paymentId());
            if (paymentLookup == null) {
                throw new BusinessException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND",
                        "Payment was not found");
            }
            UUID tenantId = uuid(paymentLookup.get("tenant_id"));
            return tenantTx.executeInTenant(tenantId, () -> {
                Map<String, Object> payment = queryOne("""
                        SELECT * FROM vrmhr_billing.billing_payments
                        WHERE payment_id = ? AND is_deleted = FALSE FOR UPDATE
                        """, request.paymentId());
                if (payment == null) {
                    throw new BusinessException(HttpStatus.NOT_FOUND, "PAYMENT_NOT_FOUND",
                            "Payment was not found");
                }
                if ("REFUNDED".equals(str(payment.get("payment_status")))) {
                    throw new BusinessException(HttpStatus.CONFLICT, "PAYMENT_ALREADY_REFUNDED",
                            "This payment is already fully refunded");
                }
                long amount = request.amountPaise();
                long refundable = longValue(payment.get("amount_paise")) - longValue(payment.get("refunded_paise"));
                if (amount <= 0 || amount > refundable) {
                    throw bad("Refund amount must be positive and not more than the refundable balance");
                }
                Map<String, Object> invoice = queryOne("""
                        SELECT * FROM vrmhr_billing.billing_invoices WHERE payment_id = ?
                        """, request.paymentId());
                if (invoice == null) {
                    throw new BusinessException(HttpStatus.CONFLICT, "INVOICE_NOT_FOUND",
                            "The invoice for this payment was not found");
                }
                if ("RAZORPAY".equals(str(payment.get("gateway")))
                        && payment.get("gateway_payment_id") != null
                        && properties.razorpayConfigured()) {
                    razorpay.refundPayment(str(payment.get("gateway_payment_id")), amount);
                }
                long refundedAfter = longValue(payment.get("refunded_paise")) + amount;
                String newStatus = refundedAfter >= longValue(payment.get("amount_paise"))
                        ? "REFUNDED" : "PARTIALLY_REFUNDED";
                jdbc.update("""
                        UPDATE vrmhr_billing.billing_payments
                        SET refunded_paise = ?, payment_status = ?, updated_by = ?,
                            updated_at = CURRENT_TIMESTAMP, row_version = row_version + 1
                        WHERE payment_id = ?
                        """, refundedAfter, newStatus, actorId, request.paymentId());
                LocalDate today = LocalDate.now(Pricing.IST);
                String fy = Pricing.financialYear(today);
                boolean testMode = Boolean.TRUE.equals(invoice.get("test_mode"));
                long serial = nextSerial(testMode ? "TEST_CREDIT_NOTE" : "CREDIT_NOTE",
                        fy, testMode ? "TEST" : "CRN");
                String creditNoteNumber = Pricing.serial(testMode ? "TEST" : "CRN", today, serial);
                long invoiceTotal = Math.max(1, longValue(invoice.get("total_paise")));
                long taxableReversal = BigDecimal.valueOf(longValue(invoice.get("taxable_paise")))
                        .multiply(BigDecimal.valueOf(amount))
                        .divide(BigDecimal.valueOf(invoiceTotal), 0, RoundingMode.HALF_UP)
                        .longValueExact();
                long taxReversal = amount - taxableReversal;
                long invoiceTax = longValue(invoice.get("cgst_paise"))
                        + longValue(invoice.get("sgst_paise")) + longValue(invoice.get("igst_paise"));
                long cgst = 0;
                long sgst = 0;
                long igst = 0;
                if (invoiceTax > 0) {
                    cgst = BigDecimal.valueOf(longValue(invoice.get("cgst_paise")))
                            .multiply(BigDecimal.valueOf(taxReversal))
                            .divide(BigDecimal.valueOf(invoiceTax), 0, RoundingMode.HALF_UP)
                            .longValueExact();
                    igst = BigDecimal.valueOf(longValue(invoice.get("igst_paise")))
                            .multiply(BigDecimal.valueOf(taxReversal))
                            .divide(BigDecimal.valueOf(invoiceTax), 0, RoundingMode.HALF_UP)
                            .longValueExact();
                    sgst = taxReversal - cgst - igst;
                }
                UUID creditNoteId = UUID.randomUUID();
                jdbc.update("""
                        INSERT INTO vrmhr_billing.billing_credit_notes
                            (credit_note_id, tenant_id, invoice_id, payment_id, credit_note_number,
                             financial_year, credit_note_date, reason, amount_paise,
                             taxable_reversal_paise, cgst_paise, sgst_paise, igst_paise,
                             total_paise, currency, test_mode, created_by)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """, creditNoteId, tenantId, uuid(invoice.get("invoice_id")),
                        request.paymentId(), creditNoteNumber, fy, today, request.reason().trim(),
                        amount, taxableReversal, cgst, sgst, igst, amount,
                        str(invoice.get("currency")), testMode, actorId);
                Map<String, Object> creditRow = queryOne("""
                        SELECT * FROM vrmhr_billing.billing_credit_notes WHERE credit_note_id = ?
                        """, creditNoteId);
                Map<String, Object> refundMeta = new LinkedHashMap<>();
                refundMeta.put("tenantId", tenantId.toString());
                refundMeta.put("paymentId", request.paymentId().toString());
                refundMeta.put("amountPaise", amount);
                refundMeta.put("reason", request.reason().trim());
                refundMeta.put("creditNoteNumber", creditNoteNumber);
                audit(tenantId, actorId, "BILLING_REFUND_PROCESSED", request.paymentId(), refundMeta);
                audit(tenantId, actorId, "BILLING_CREDIT_NOTE_ISSUED", creditNoteId, refundMeta);
                Map<String, Object> refreshed = queryOne("""
                        SELECT * FROM vrmhr_billing.billing_payments WHERE payment_id = ?
                        """, request.paymentId());
                return new RefundResponse(mapPayment(refreshed), mapCreditNote(creditRow), false);
            });
        });
    }

    public List<PaymentResponse> listPayments(UUID tenantId) {
        return platformTx.execute(() -> {
            String sql = "SELECT * FROM vrmhr_billing.billing_payments WHERE is_deleted = FALSE"
                    + (tenantId == null ? "" : " AND tenant_id = ?")
                    + " ORDER BY paid_at DESC LIMIT 500";
            Object[] args = tenantId == null ? new Object[0] : new Object[]{tenantId};
            return jdbc.query(sql, (rs, rowNum) -> mapPaymentRow(rs), args).stream().toList();
        });
    }

    public List<InvoiceResponse> listInvoices(UUID tenantId) {
        return platformTx.execute(() -> {
            String sql = "SELECT * FROM vrmhr_billing.billing_invoices"
                    + (tenantId == null ? "" : " WHERE tenant_id = ?")
                    + " ORDER BY created_at DESC LIMIT 500";
            Object[] args = tenantId == null ? new Object[0] : new Object[]{tenantId};
            return jdbc.query(sql, (rs, rowNum) -> mapInvoiceRow(rs), args).stream().toList();
        });
    }

    public List<CreditNoteResponse> listCreditNotes(UUID tenantId) {
        return platformTx.execute(() -> {
            String sql = "SELECT * FROM vrmhr_billing.billing_credit_notes"
                    + (tenantId == null ? "" : " WHERE tenant_id = ?")
                    + " ORDER BY created_at DESC LIMIT 500";
            Object[] args = tenantId == null ? new Object[0] : new Object[]{tenantId};
            return jdbc.query(sql, (rs, rowNum) -> mapCreditNoteRow(rs), args).stream().toList();
        });
    }

    public List<PaymentResponse> listTenantPayments(UUID tenantId) {
        return tenantTx.executeInTenant(tenantId, () -> jdbc.query("""
                SELECT * FROM vrmhr_billing.billing_payments
                WHERE tenant_id = ? AND is_deleted = FALSE ORDER BY paid_at DESC LIMIT 500
                """, (rs, rowNum) -> mapPaymentRow(rs), tenantId));
    }

    public List<InvoiceResponse> listTenantInvoices(UUID tenantId) {
        return tenantTx.executeInTenant(tenantId, () -> jdbc.query("""
                SELECT * FROM vrmhr_billing.billing_invoices
                WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 500
                """, (rs, rowNum) -> mapInvoiceRow(rs), tenantId));
    }

    public List<CreditNoteResponse> listTenantCreditNotes(UUID tenantId) {
        return tenantTx.executeInTenant(tenantId, () -> jdbc.query("""
                SELECT * FROM vrmhr_billing.billing_credit_notes
                WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 500
                """, (rs, rowNum) -> mapCreditNoteRow(rs), tenantId));
    }

    public InvoiceResponse getTenantInvoice(UUID tenantId, UUID invoiceId) {
        return tenantTx.executeInTenant(tenantId, () -> {
            Map<String, Object> row = queryOne("""
                    SELECT * FROM vrmhr_billing.billing_invoices
                    WHERE invoice_id = ? AND tenant_id = ?
                    """, invoiceId, tenantId);
            if (row == null) {
                throw new BusinessException(HttpStatus.NOT_FOUND, "INVOICE_NOT_FOUND",
                        "Invoice was not found");
            }
            return mapInvoice(row);
        });
    }

    public byte[] getTenantInvoicePdf(UUID tenantId, UUID invoiceId) {
        return InvoicePdfRenderer.render(getTenantInvoice(tenantId, invoiceId));
    }

    public List<OverdueTenantResponse> listOverdueTenants() {
        return platformTx.execute(() -> {
            LocalDate today = LocalDate.now(Pricing.IST);
            return jdbc.query("""
                    SELECT s.tenant_id, t.display_name, t.slug, p.code AS plan_code,
                           s.subscription_status, s.current_period_end
                    FROM vrmhr_tenant.tenant_subscriptions s
                    JOIN vrmhr_tenant.tenant_tenants t ON t.tenant_id = s.tenant_id
                    JOIN vrmhr_sys.sys_subscription_plans p ON p.plan_id = s.plan_id
                    WHERE s.is_deleted = FALSE AND t.is_deleted = FALSE
                      AND s.subscription_status IN ('ACTIVE', 'PAST_DUE')
                      AND s.current_period_end <= ?
                    ORDER BY s.current_period_end
                    """, (rs, rowNum) -> {
                LocalDate periodEnd = rs.getDate("current_period_end").toLocalDate();
                long daysOverdue = Math.max(0, ChronoUnit.DAYS.between(periodEnd, today));
                boolean locked = !today.isBefore(periodEnd.plusDays(TenantSubscriptionService.GRACE_DAYS));
                return new OverdueTenantResponse(
                        rs.getObject("tenant_id", UUID.class),
                        rs.getString("display_name"),
                        rs.getString("slug"),
                        rs.getString("plan_code"),
                        rs.getString("subscription_status"),
                        periodEnd,
                        daysOverdue,
                        locked);
            }, java.sql.Date.valueOf(today));
        });
    }

    public String exportGstRegister(LocalDate from, LocalDate to) {
        return platformTx.execute(() -> {
            LocalDate start = from == null ? LocalDate.now(Pricing.IST).withMonth(1).withDayOfMonth(1) : from;
            LocalDate end = to == null ? LocalDate.now(Pricing.IST) : to;
            StringBuilder csv = new StringBuilder();
            csv.append("documentType,documentNumber,documentDate,financialYear,recipientGstin,")
                    .append("recipientLegalName,recipientState,placeOfSupply,sacCode,taxablePaise,")
                    .append("taxRatePercent,cgstPaise,sgstPaise,igstPaise,totalPaise,currency\n");
            jdbc.query("""
                    SELECT * FROM vrmhr_billing.billing_invoices
                    WHERE invoice_date BETWEEN ? AND ? AND test_mode = FALSE
                    ORDER BY invoice_date, invoice_number
                    """, rs -> {
                csv.append("INVOICE,")
                        .append(csvCell(rs.getString("invoice_number"))).append(',')
                        .append(rs.getDate("invoice_date").toLocalDate()).append(',')
                        .append(csvCell(rs.getString("financial_year"))).append(',')
                        .append(csvCell(rs.getString("recipient_gstin"))).append(',')
                        .append(csvCell(rs.getString("recipient_legal_name"))).append(',')
                        .append(csvCell(rs.getString("recipient_state"))).append(',')
                        .append(csvCell(rs.getString("place_of_supply_state"))).append(',')
                        .append(csvCell(rs.getString("sac_code"))).append(',')
                        .append(rs.getLong("taxable_paise")).append(',')
                        .append(BigDecimal.valueOf(rs.getInt("tax_rate_bp"))
                                .movePointLeft(2).stripTrailingZeros().toPlainString()).append(',')
                        .append(rs.getLong("cgst_paise")).append(',')
                        .append(rs.getLong("sgst_paise")).append(',')
                        .append(rs.getLong("igst_paise")).append(',')
                        .append(rs.getLong("total_paise")).append(',')
                        .append(csvCell(rs.getString("currency"))).append('\n');
            }, java.sql.Date.valueOf(start), java.sql.Date.valueOf(end));
            jdbc.query("""
                    SELECT c.*, i.recipient_gstin, i.recipient_legal_name, i.recipient_state,
                           i.place_of_supply_state, i.sac_code, i.tax_rate_bp, i.currency
                    FROM vrmhr_billing.billing_credit_notes c
                    JOIN vrmhr_billing.billing_invoices i ON i.invoice_id = c.invoice_id
                    WHERE c.credit_note_date BETWEEN ? AND ? AND c.test_mode = FALSE
                    ORDER BY c.credit_note_date, c.credit_note_number
                    """, rs -> {
                csv.append("CREDIT_NOTE,")
                        .append(csvCell(rs.getString("credit_note_number"))).append(',')
                        .append(rs.getDate("credit_note_date").toLocalDate()).append(',')
                        .append(csvCell(rs.getString("financial_year"))).append(',')
                        .append(csvCell(rs.getString("recipient_gstin"))).append(',')
                        .append(csvCell(rs.getString("recipient_legal_name"))).append(',')
                        .append(csvCell(rs.getString("recipient_state"))).append(',')
                        .append(csvCell(rs.getString("place_of_supply_state"))).append(',')
                        .append(csvCell(rs.getString("sac_code"))).append(',')
                        .append(rs.getLong("taxable_reversal_paise")).append(',')
                        .append(BigDecimal.valueOf(rs.getInt("tax_rate_bp"))
                                .movePointLeft(2).stripTrailingZeros().toPlainString()).append(',')
                        .append(rs.getLong("cgst_paise")).append(',')
                        .append(rs.getLong("sgst_paise")).append(',')
                        .append(rs.getLong("igst_paise")).append(',')
                        .append(rs.getLong("total_paise")).append(',')
                        .append(csvCell(rs.getString("currency"))).append('\n');
            }, java.sql.Date.valueOf(start), java.sql.Date.valueOf(end));
            return csv.toString();
        });
    }

    public ReconcileResponse reconcile(ReconcileRequest request) {
        return platformTx.execute(() -> {
            if (!properties.razorpayConfigured()) {
                return new ReconcileResponse(false, 0, 0, 0,
                        "Razorpay keys are not configured; no gateway reconciliation was possible");
            }
            String sql = """
                    SELECT order_id, tenant_id, gateway_order_id FROM vrmhr_billing.billing_orders
                    WHERE order_status = 'PENDING' AND gateway = 'RAZORPAY'
                      AND gateway_order_id IS NOT NULL AND is_deleted = FALSE
                    """ + (request != null && request.orderId() != null ? " AND order_id = ?" : "")
                    + " ORDER BY created_at LIMIT 100";
            Object[] args = request != null && request.orderId() != null
                    ? new Object[]{request.orderId()} : new Object[0];
            List<Map<String, Object>> orders = jdbc.queryForList(sql, args);
            int checked = 0;
            int activated = 0;
            int failed = 0;
            for (Map<String, Object> pending : orders) {
                UUID orderId = uuid(pending.get("order_id"));
                UUID tenantId = uuid(pending.get("tenant_id"));
                String gatewayOrderId = str(pending.get("gateway_order_id"));
                checked++;
                try {
                    List<Map<String, Object>> payments = razorpay.fetchOrderPayments(gatewayOrderId);
                    Map<String, Object> captured = null;
                    for (Map<String, Object> payment : payments) {
                        if ("captured".equalsIgnoreCase(str(payment.get("status")))
                                && gatewayOrderId.equals(str(payment.get("order_id")))) {
                            captured = payment;
                            break;
                        }
                    }
                    if (captured == null) {
                        continue;
                    }
                    String paymentId = str(captured.get("id"));
                    tenantTx.executeInTenant(tenantId, () -> {
                        Map<String, Object> order = lockOrder(orderId);
                        completePayment(order, paymentId, "RAZORPAY", SYSTEM_ACTOR, null, true);
                        Map<String, Object> meta = new LinkedHashMap<>();
                        meta.put("orderId", orderId.toString());
                        meta.put("tenantId", tenantId.toString());
                        meta.put("paymentId", paymentId);
                        audit(tenantId, SYSTEM_ACTOR, "BILLING_RECONCILED", orderId, meta);
                        return null;
                    });
                    activated++;
                } catch (RuntimeException ex) {
                    failed++;
                }
            }
            return new ReconcileResponse(true, checked, activated, failed,
                    "Reconciled " + checked + " pending orders");
        });
    }

    // ------------------------------------------------------------------
    // Mapping helpers
    // ------------------------------------------------------------------

    private Map<String, Object> lockOrder(UUID orderId) {
        Map<String, Object> order = queryOne("""
                SELECT * FROM vrmhr_billing.billing_orders
                WHERE order_id = ? AND is_deleted = FALSE FOR UPDATE
                """, orderId);
        if (order == null) {
            throw new BusinessException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND",
                    "Billing order was not found");
        }
        return order;
    }

    private void requireOrderTenant(Map<String, Object> order, UUID tenantId) {
        if (!tenantId.equals(uuid(order.get("tenant_id")))) {
            throw new BusinessException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND",
                    "Billing order was not found");
        }
    }

    private void requireTenant(UUID tenantId) {
        Tenant tenant = tenantRepository.findById(tenantId).orElse(null);
        if (tenant == null) {
            throw new BusinessException(HttpStatus.NOT_FOUND, "TENANT_NOT_FOUND",
                    "Tenant was not found");
        }
    }

    private Map<String, Object> queryOne(String sql, Object... args) {
        List<Map<String, Object>> rows = jdbc.queryForList(sql, args);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private void audit(UUID tenantId, UUID actorId, String action, UUID entityId,
                       Map<String, Object> metadata) {
        Map<String, Object> meta = new LinkedHashMap<>(metadata);
        meta.put("tenantId", tenantId.toString());
        auditService.recordSystem(tenantId, action, entityTypeFor(action), entityId, meta);
        if (actorId != null && !SYSTEM_ACTOR.equals(actorId) && isPlatformActor(actorId)) {
            auditService.recordPlatformEvent(actorId, action, entityTypeFor(action), entityId, meta);
        } else {
            auditService.recordPlatformSystemEvent(action, entityTypeFor(action), entityId, meta);
        }
    }

    private boolean isPlatformActor(UUID actorId) {
        Integer count = jdbc.queryForObject("""
                SELECT count(*) FROM vrmhr_sys.sys_platform_users
                WHERE platform_user_id = ? AND is_deleted = FALSE
                """, Integer.class, actorId);
        return count != null && count > 0;
    }

    private String entityTypeFor(String action) {
        if (action.startsWith("BILLING_PROFILE")) {
            return "BILLING_PROFILE";
        }
        if (action.startsWith("BILLING_INVOICE")) {
            return "BILLING_INVOICE";
        }
        if (action.startsWith("BILLING_CREDIT_NOTE")) {
            return "BILLING_CREDIT_NOTE";
        }
        if (action.startsWith("BILLING_ORDER") || action.startsWith("BILLING_PAYMENT")) {
            return "BILLING_PAYMENT";
        }
        return "BILLING";
    }

    private void notifyAdmins(UUID tenantId, String templateCode, String title, String body,
                              String actionUrl) {
        List<UUID> admins = jdbc.queryForList("""
                SELECT DISTINCT u.tenant_user_id
                FROM vrmhr_tenant.tenant_users u
                JOIN vrmhr_iam.iam_user_role_assignments a
                  ON a.tenant_id = u.tenant_id AND a.tenant_user_id = u.tenant_user_id
                 AND a.is_deleted = FALSE AND a.is_active = TRUE
                JOIN vrmhr_iam.iam_roles r ON r.role_id = a.role_id AND r.is_deleted = FALSE
                WHERE u.tenant_id = ? AND u.is_deleted = FALSE AND u.is_active = TRUE
                  AND r.code IN ('TENANT_ADMIN', 'HR_ADMIN')
                """, UUID.class, tenantId);
        for (UUID adminId : admins) {
            jdbc.update("""
                    INSERT INTO vrmhr_notif.notif_notifications
                        (notification_id, tenant_id, user_id, template_code, title, body,
                         entity_type, entity_id, action_url, is_read, created_at)
                    VALUES (gen_random_uuid(), ?, ?, ?, ?, ?, 'SUBSCRIPTION', ?, ?, FALSE,
                            CURRENT_TIMESTAMP)
                    ON CONFLICT DO NOTHING
                    """, tenantId, adminId, templateCode, title, body, tenantId, actionUrl);
        }
    }

    private PaymentResponse mapPayment(Map<String, Object> row) {
        if (row == null) {
            return null;
        }
        return new PaymentResponse(
                uuid(row.get("payment_id")), uuid(row.get("tenant_id")), uuid(row.get("order_id")),
                longValue(row.get("amount_paise")), longValue(row.get("tds_paise")),
                longValue(row.get("gross_paise")), longValue(row.get("refunded_paise")),
                str(row.get("currency")), str(row.get("payment_status")), str(row.get("gateway")),
                str(row.get("gateway_payment_id")), str(row.get("payment_reference")),
                dateOrNull(row.get("payment_date")), instant(row.get("paid_at")),
                str(row.get("notes")));
    }

    private PaymentResponse mapPaymentRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new PaymentResponse(
                rs.getObject("payment_id", UUID.class), rs.getObject("tenant_id", UUID.class),
                rs.getObject("order_id", UUID.class), rs.getLong("amount_paise"),
                rs.getLong("tds_paise"), rs.getLong("gross_paise"), rs.getLong("refunded_paise"),
                rs.getString("currency"), rs.getString("payment_status"), rs.getString("gateway"),
                rs.getString("gateway_payment_id"), rs.getString("payment_reference"),
                rs.getDate("payment_date") == null ? null : rs.getDate("payment_date").toLocalDate(),
                rs.getTimestamp("paid_at").toInstant(), rs.getString("notes"));
    }

    private InvoiceResponse mapInvoice(Map<String, Object> row) {
        if (row == null) {
            return null;
        }
        return new InvoiceResponse(
                uuid(row.get("invoice_id")), uuid(row.get("tenant_id")), uuid(row.get("order_id")),
                uuid(row.get("payment_id")), str(row.get("invoice_number")),
                str(row.get("financial_year")), str(row.get("document_title")),
                date(row.get("invoice_date")), str(row.get("supplier_legal_name")),
                str(row.get("supplier_address")), str(row.get("supplier_state")),
                str(row.get("supplier_gstin")), str(row.get("recipient_legal_name")),
                str(row.get("recipient_address")), str(row.get("recipient_state")),
                str(row.get("recipient_gstin")), str(row.get("place_of_supply_state")),
                str(row.get("sac_code")), str(row.get("plan_code")), str(row.get("plan_name")),
                str(row.get("billing_cycle")), date(row.get("period_start")),
                date(row.get("period_end")), longValue(row.get("base_amount_paise")),
                longValue(row.get("proration_credit_paise")), longValue(row.get("taxable_paise")),
                (int) longValue(row.get("tax_rate_bp")), longValue(row.get("cgst_paise")),
                longValue(row.get("sgst_paise")), longValue(row.get("igst_paise")),
                longValue(row.get("total_paise")),                 str(row.get("currency")),
                Boolean.TRUE.equals(row.get("tax_applied")), str(row.get("authorised_signatory")),
                instant(row.get("created_at")), Boolean.TRUE.equals(row.get("test_mode")));
    }

    private InvoiceResponse mapInvoiceRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new InvoiceResponse(
                rs.getObject("invoice_id", UUID.class), rs.getObject("tenant_id", UUID.class),
                rs.getObject("order_id", UUID.class), rs.getObject("payment_id", UUID.class),
                rs.getString("invoice_number"), rs.getString("financial_year"),
                rs.getString("document_title"), rs.getDate("invoice_date").toLocalDate(),
                rs.getString("supplier_legal_name"), rs.getString("supplier_address"),
                rs.getString("supplier_state"), rs.getString("supplier_gstin"),
                rs.getString("recipient_legal_name"), rs.getString("recipient_address"),
                rs.getString("recipient_state"), rs.getString("recipient_gstin"),
                rs.getString("place_of_supply_state"), rs.getString("sac_code"),
                rs.getString("plan_code"), rs.getString("plan_name"),
                rs.getString("billing_cycle"), rs.getDate("period_start").toLocalDate(),
                rs.getDate("period_end").toLocalDate(), rs.getLong("base_amount_paise"),
                rs.getLong("proration_credit_paise"), rs.getLong("taxable_paise"),
                rs.getInt("tax_rate_bp"), rs.getLong("cgst_paise"), rs.getLong("sgst_paise"),
                rs.getLong("igst_paise"), rs.getLong("total_paise"), rs.getString("currency"),
                rs.getBoolean("tax_applied"), rs.getString("authorised_signatory"),
                rs.getTimestamp("created_at").toInstant(), rs.getBoolean("test_mode"));
    }

    private CreditNoteResponse mapCreditNote(Map<String, Object> row) {
        if (row == null) {
            return null;
        }
        return new CreditNoteResponse(
                uuid(row.get("credit_note_id")), uuid(row.get("tenant_id")),
                uuid(row.get("invoice_id")), uuid(row.get("payment_id")),
                str(row.get("credit_note_number")), str(row.get("financial_year")),
                date(row.get("credit_note_date")), str(row.get("reason")),
                longValue(row.get("amount_paise")), longValue(row.get("taxable_reversal_paise")),
                longValue(row.get("cgst_paise")), longValue(row.get("sgst_paise")),
                longValue(row.get("igst_paise")), longValue(row.get("total_paise")),
                str(row.get("currency")), instant(row.get("created_at")),
                Boolean.TRUE.equals(row.get("test_mode")));
    }

    private CreditNoteResponse mapCreditNoteRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new CreditNoteResponse(
                rs.getObject("credit_note_id", UUID.class), rs.getObject("tenant_id", UUID.class),
                rs.getObject("invoice_id", UUID.class), rs.getObject("payment_id", UUID.class),
                rs.getString("credit_note_number"), rs.getString("financial_year"),
                rs.getDate("credit_note_date").toLocalDate(), rs.getString("reason"),
                rs.getLong("amount_paise"), rs.getLong("taxable_reversal_paise"),
                rs.getLong("cgst_paise"), rs.getLong("sgst_paise"), rs.getLong("igst_paise"),
                rs.getLong("total_paise"), rs.getString("currency"),
                rs.getTimestamp("created_at").toInstant(), rs.getBoolean("test_mode"));
    }

    public static String hmacHex(String data, String secret) {
        return hmacHex(data.getBytes(StandardCharsets.UTF_8), secret);
    }

    public static String hmacHex(byte[] data, String secret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(data));
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to compute HMAC", ex);
        }
    }

    private static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null) {
            return false;
        }
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8),
                b.getBytes(StandardCharsets.UTF_8));
    }

    private static String sha256Hex(byte[] data) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to hash payload", ex);
        }
    }

    private static String csvCell(String value) {
        if (value == null) {
            return "";
        }
        String safe = value;
        if (!safe.isEmpty() && "=+-@".indexOf(safe.charAt(0)) >= 0) {
            safe = "'" + safe;
        }
        if (safe.contains(",") || safe.contains("\"") || safe.contains("\n")) {
            safe = "\"" + safe.replace("\"", "\"\"") + "\"";
        }
        return safe;
    }

    private static String normalizeCode(String code) {
        return code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
    }

    private static String normalizeCycle(String cycle) {
        String value = cycle == null || cycle.isBlank()
                ? "MONTHLY" : cycle.trim().toUpperCase(Locale.ROOT);
        if (!"MONTHLY".equals(value) && !"ANNUAL".equals(value)) {
            throw bad("Billing cycle must be MONTHLY or ANNUAL");
        }
        return value;
    }

    private static BusinessException bad(String message) {
        return new BusinessException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", message);
    }

    private static UUID uuid(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof UUID uuid) {
            return uuid;
        }
        return UUID.fromString(value.toString());
    }

    private static String str(Object value) {
        return value == null ? null : value.toString();
    }

    private static String textOrNull(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) {
            return null;
        }
        String value = node.asString(null);
        return value == null || value.isBlank() ? null : value;
    }

    private static long longValue(Object value) {
        return value == null ? 0L : ((Number) value).longValue();
    }

    private static LocalDate date(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof LocalDate local) {
            return local;
        }
        if (value instanceof java.sql.Date sqlDate) {
            return sqlDate.toLocalDate();
        }
        return LocalDate.parse(value.toString());
    }

    private static LocalDate dateOrNull(Object value) {
        return value == null ? null : date(value);
    }

    private static Instant instant(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Instant instant) {
            return instant;
        }
        if (value instanceof Timestamp ts) {
            return ts.toInstant();
        }
        return Instant.parse(value.toString());
    }

    private record Quote(
            UUID planId,
            String planCode,
            String planName,
            String billingCycle,
            String orderKind,
            boolean downgradeScheduled,
            LocalDate effectiveDate,
            LocalDate periodStart,
            LocalDate periodEnd,
            long baseAmountPaise,
            long prorationCreditPaise,
            long taxablePaise,
            int taxRateBp,
            long cgstPaise,
            long sgstPaise,
            long igstPaise,
            long totalPaise,
            boolean taxApplied,
            boolean interState,
            String documentTitle,
            String currency,
            String recipientState,
            BillingSettings settings,
            SysSubscriptionPlan plan) {
    }
}

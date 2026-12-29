package com.vrevium.hris.billing;

import com.vrevium.hris.billing.BillingDtos.CreditNoteResponse;
import com.vrevium.hris.billing.BillingDtos.InvoiceResponse;
import com.vrevium.hris.billing.BillingDtos.OfflinePaymentRequest;
import com.vrevium.hris.billing.BillingDtos.OverdueTenantResponse;
import com.vrevium.hris.billing.BillingDtos.PaymentResponse;
import com.vrevium.hris.billing.BillingDtos.PaymentResultResponse;
import com.vrevium.hris.billing.BillingDtos.ReconcileRequest;
import com.vrevium.hris.billing.BillingDtos.ReconcileResponse;
import com.vrevium.hris.billing.BillingDtos.RefundRequest;
import com.vrevium.hris.billing.BillingDtos.RefundResponse;
import com.vrevium.hris.platform.service.PlatformSubscriptionService;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.security.PlatformRoles;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Platform billing console: payments, offline bank transfer entry, invoices,
 * credit notes, refunds, overdue tenants, GST register export and MRR.
 */
@RestController
@RequestMapping("/api/v1/platform/billing")
@PreAuthorize(PlatformRoles.HAS_ANY_PLATFORM_ROLE)
public class PlatformBillingController {

    private final BillingService billingService;
    private final PlatformSubscriptionService subscriptionService;

    public PlatformBillingController(
            BillingService billingService,
            PlatformSubscriptionService subscriptionService) {
        this.billingService = billingService;
        this.subscriptionService = subscriptionService;
    }

    @GetMapping("/summary")
    public Map<String, Object> summary() {
        return subscriptionService.billingSummary();
    }

    @GetMapping("/payments")
    public List<PaymentResponse> payments(@RequestParam(required = false) UUID tenantId) {
        return billingService.listPayments(tenantId);
    }

    @GetMapping("/invoices")
    public List<InvoiceResponse> invoices(@RequestParam(required = false) UUID tenantId) {
        return billingService.listInvoices(tenantId);
    }

    @GetMapping("/credit-notes")
    public List<CreditNoteResponse> creditNotes(@RequestParam(required = false) UUID tenantId) {
        return billingService.listCreditNotes(tenantId);
    }

    @GetMapping("/overdue")
    public List<OverdueTenantResponse> overdue() {
        return billingService.listOverdueTenants();
    }

    @PostMapping("/offline-payments")
    @ResponseStatus(HttpStatus.CREATED)
    public PaymentResultResponse recordOffline(
            @Valid @RequestBody OfflinePaymentRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return billingService.recordOfflinePayment(request, principal.userId());
    }

    @PostMapping("/refunds")
    public RefundResponse refund(
            @Valid @RequestBody RefundRequest request,
            @AuthenticationPrincipal AuthenticatedUser principal) {
        return billingService.refund(request, principal.userId());
    }

    @PostMapping("/reconcile")
    public ReconcileResponse reconcile(@RequestBody(required = false) ReconcileRequest request) {
        return billingService.reconcile(request);
    }

    @GetMapping("/gst-register")
    public ResponseEntity<String> gstRegister(
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        String csv = billingService.exportGstRegister(from, to);
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("gst-register.csv").build().toString())
                .body(csv);
    }
}

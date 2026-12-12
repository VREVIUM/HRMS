package com.vrevium.hris.org.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.org.dto.OrganizationProfileResponse;
import com.vrevium.hris.org.dto.OrganizationProfileUpdateRequest;
import com.vrevium.hris.org.entity.OrganizationProfile;
import com.vrevium.hris.org.mapper.OrgMapper;
import com.vrevium.hris.org.repository.OrganizationProfileRepository;
import com.vrevium.hris.org.validation.OrgValidation;
import com.vrevium.hris.platform.service.PlatformReferenceLookup;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class OrganizationProfileService {

    private final OrganizationProfileRepository profileRepository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;
    private final PlatformReferenceLookup referenceLookup;

    public OrganizationProfileService(
            OrganizationProfileRepository profileRepository,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor,
            AuditService auditService,
            PlatformReferenceLookup referenceLookup) {
        this.profileRepository = profileRepository;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
        this.referenceLookup = referenceLookup;
    }

    public OrganizationProfileResponse get(AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(
                tenantId, () -> OrgMapper.toResponse(loadProfile(tenantId)));
    }

    public OrganizationProfileResponse update(
            OrganizationProfileUpdateRequest request,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();

        return transactionCallback.executeInTenant(tenantId, () -> {
            OrganizationProfile profile = loadProfile(tenantId);

            String country = OrgValidation.normalizeCountry(request.country());
            String currency = request.currency() == null || request.currency().isBlank()
                    ? profile.getCurrency()
                    : request.currency().trim().toUpperCase(Locale.ROOT);
            String timezone = request.timezone().trim();
            String dateFormat = request.dateFormat().trim();
            String state = OrgValidation.normalizeOptional(request.state());
            String city = OrgValidation.normalizeOptional(request.city());

            var countryId = referenceLookup.requireCountry(country);
            var stateId = state == null ? null : referenceLookup.requireState(countryId, state);
            var cityId = city == null ? null : referenceLookup.requireCity(
                    stateId == null
                            ? throwCityWithoutState()
                            : stateId,
                    city);
            referenceLookup.requireCurrency(currency);
            referenceLookup.requireTimezone(timezone);
            referenceLookup.requireDateFormat(dateFormat);

            profile.update(
                    OrgValidation.normalizeOptional(request.legalName()),
                    OrgValidation.normalizeOptional(request.logoUrl()),
                    OrgValidation.normalizeOptional(request.website()),
                    normalizeEmail(request.businessEmail()),
                    OrgValidation.normalizeOptional(request.contactNumber()),
                    OrgValidation.normalizeOptional(request.addressLine1()),
                    OrgValidation.normalizeOptional(request.addressLine2()),
                    city,
                    state,
                    OrgValidation.normalizeOptional(request.pinCode()),
                    country,
                    countryId,
                    stateId,
                    cityId,
                    currency,
                    timezone,
                    dateFormat,
                    request.weekStart().shortValue(),
                    request.financialYearStartMonth().shortValue(),
                    request.defaultWorkingDays().shortValue(),
                    OrgValidation.normalizePrefix(request.employeeCodePrefix()),
                    actorId);

            profileRepository.saveAndFlush(profile);
            auditService.record("ORG_SETTINGS_CHANGED", "ORGANIZATION_PROFILE",
                    profile.getOrganizationProfileId(),
                    Map.of("timezone", profile.getTimezone()));
            return OrgMapper.toResponse(profile);
        });
    }

    private OrganizationProfile loadProfile(UUID tenantId) {
        return profileRepository.findActiveByTenantId(tenantId)
                .orElseThrow(() -> new BusinessException(
                        HttpStatus.NOT_FOUND,
                        "NOT_FOUND",
                        "Organization profile was not found"));
    }

    private UUID throwCityWithoutState() {
        throw new BusinessException(
                HttpStatus.BAD_REQUEST,
                "VALIDATION_ERROR",
                "A state is required when a city is provided");
    }

    private String normalizeEmail(String value) {
        String normalized = OrgValidation.normalizeOptional(value);
        return normalized == null ? null : normalized.toLowerCase(Locale.ROOT);
    }
}

package com.vrevium.hris.platform.service;

import com.vrevium.hris.common.persistence.CodedMasterEntity;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.CityRequest;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.CityResponse;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.CountryRequest;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.CountryResponse;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.CurrencyResponse;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.DateFormatResponse;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.LeaveCategoryRequest;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.MasterRequest;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.MasterResponse;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.StateRequest;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.StateResponse;
import com.vrevium.hris.platform.dto.PlatformMasterDtos.TimezoneResponse;
import com.vrevium.hris.platform.entity.SysAttendanceStatus;
import com.vrevium.hris.platform.entity.SysCity;
import com.vrevium.hris.platform.entity.SysCountry;
import com.vrevium.hris.platform.entity.SysDocumentCategory;
import com.vrevium.hris.platform.entity.SysEmploymentType;
import com.vrevium.hris.platform.entity.SysGender;
import com.vrevium.hris.platform.entity.SysLeaveCategory;
import com.vrevium.hris.platform.entity.SysMaritalStatus;
import com.vrevium.hris.platform.entity.SysPunchType;
import com.vrevium.hris.platform.entity.SysState;
import com.vrevium.hris.platform.repository.SysAttendanceStatusRepository;
import com.vrevium.hris.platform.repository.SysCityRepository;
import com.vrevium.hris.platform.repository.SysCountryRepository;
import com.vrevium.hris.platform.repository.SysCurrencyRepository;
import com.vrevium.hris.platform.repository.SysDateFormatRepository;
import com.vrevium.hris.platform.repository.SysDocumentCategoryRepository;
import com.vrevium.hris.platform.repository.SysEmploymentTypeRepository;
import com.vrevium.hris.platform.repository.SysGenderRepository;
import com.vrevium.hris.platform.repository.SysLeaveCategoryRepository;
import com.vrevium.hris.platform.repository.SysMaritalStatusRepository;
import com.vrevium.hris.platform.repository.SysPunchTypeRepository;
import com.vrevium.hris.platform.repository.SysStateRepository;
import com.vrevium.hris.platform.repository.SysTimezoneRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Read and write operations for the PLATFORM-owned global masters.
 *
 * <p>These tables live in {@code vrmhr_sys} and are shared by every tenant, so
 * they are not tenant-scoped and carry no RLS. Writes are restricted to
 * PLATFORM_ADMIN by the controllers; tenants read the same data through the
 * read-only endpoints.</p>
 */
@Service
public class PlatformMasterDataService {

    private final SysCountryRepository countryRepository;
    private final SysStateRepository stateRepository;
    private final SysCityRepository cityRepository;
    private final SysCurrencyRepository currencyRepository;
    private final SysTimezoneRepository timezoneRepository;
    private final SysDateFormatRepository dateFormatRepository;
    private final SysDocumentCategoryRepository documentCategoryRepository;
    private final SysEmploymentTypeRepository employmentTypeRepository;
    private final SysGenderRepository genderRepository;
    private final SysMaritalStatusRepository maritalStatusRepository;
    private final SysLeaveCategoryRepository leaveCategoryRepository;
    private final SysPunchTypeRepository punchTypeRepository;
    private final SysAttendanceStatusRepository attendanceStatusRepository;

    public PlatformMasterDataService(
            SysCountryRepository countryRepository,
            SysStateRepository stateRepository,
            SysCityRepository cityRepository,
            SysCurrencyRepository currencyRepository,
            SysTimezoneRepository timezoneRepository,
            SysDateFormatRepository dateFormatRepository,
            SysDocumentCategoryRepository documentCategoryRepository,
            SysEmploymentTypeRepository employmentTypeRepository,
            SysGenderRepository genderRepository,
            SysMaritalStatusRepository maritalStatusRepository,
            SysLeaveCategoryRepository leaveCategoryRepository,
            SysPunchTypeRepository punchTypeRepository,
            SysAttendanceStatusRepository attendanceStatusRepository) {
        this.countryRepository = countryRepository;
        this.stateRepository = stateRepository;
        this.cityRepository = cityRepository;
        this.currencyRepository = currencyRepository;
        this.timezoneRepository = timezoneRepository;
        this.dateFormatRepository = dateFormatRepository;
        this.documentCategoryRepository = documentCategoryRepository;
        this.employmentTypeRepository = employmentTypeRepository;
        this.genderRepository = genderRepository;
        this.maritalStatusRepository = maritalStatusRepository;
        this.leaveCategoryRepository = leaveCategoryRepository;
        this.punchTypeRepository = punchTypeRepository;
        this.attendanceStatusRepository = attendanceStatusRepository;
    }

    // ------------------------------------------------------------------
    // Countries
    // ------------------------------------------------------------------

    @Transactional(readOnly = true)
    public Page<CountryResponse> searchCountries(String query, Pageable pageable) {
        String trimmed = query == null ? "" : query.trim();
        Page<SysCountry> page = trimmed.isEmpty()
                ? countryRepository.findByIsDeletedFalse(pageable)
                : countryRepository.findByIsDeletedFalseAndNameContainingIgnoreCase(trimmed, pageable);
        return page.map(this::toCountry);
    }

    @Transactional(readOnly = true)
    public List<CountryResponse> listCountries() {
        return countryRepository.findAllByIsDeletedFalseOrderByNameAsc().stream()
                .map(this::toCountry)
                .toList();
    }

    @Transactional
    public CountryResponse createCountry(CountryRequest request, UUID actorId) {
        String isoCode = request.isoCode().trim().toUpperCase(Locale.ROOT);
        if (countryRepository.existsByIsoCodeIgnoreCaseAndIsDeletedFalse(isoCode)) {
            throw conflict("COUNTRY_ALREADY_EXISTS", "A country with this ISO code already exists");
        }
        SysCountry country = new SysCountry(
                isoCode,
                request.iso3Code().trim().toUpperCase(Locale.ROOT),
                request.name().trim(),
                actorId);
        countryRepository.saveAndFlush(country);
        if (Boolean.TRUE.equals(request.isDefault())) {
            makeCountryDefault(country, actorId);
        }
        return toCountry(country);
    }

    @Transactional
    public CountryResponse updateCountry(UUID countryId, CountryRequest request, UUID actorId) {
        SysCountry country = countryRepository.findById(countryId)
                .filter(SysCountry::isActive)
                .orElseThrow(() -> notFound("Country"));
        country.update(
                request.isoCode().trim().toUpperCase(Locale.ROOT),
                request.iso3Code().trim().toUpperCase(Locale.ROOT),
                request.name().trim(),
                true,
                actorId);
        countryRepository.saveAndFlush(country);
        if (Boolean.TRUE.equals(request.isDefault())) {
            makeCountryDefault(country, actorId);
        }
        return toCountry(country);
    }

    private void makeCountryDefault(SysCountry country, UUID actorId) {
        countryRepository.findFirstByIsDefaultTrueAndIsDeletedFalse()
                .filter(existing -> !existing.getCountryId().equals(country.getCountryId()))
                .ifPresent(existing -> {
                    existing.clearDefault(actorId);
                    countryRepository.save(existing);
                });
        country.markDefault(actorId);
        countryRepository.saveAndFlush(country);
    }

    // ------------------------------------------------------------------
    // States and cities
    // ------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<StateResponse> listStates(String countryCode) {
        if (countryCode == null || countryCode.isBlank()) {
            return stateRepository.findByIsDeletedFalseOrderByNameAsc().stream()
                    .map(this::toState)
                    .toList();
        }
        SysCountry country = countryRepository
                .findByIsoCodeIgnoreCaseAndIsDeletedFalse(countryCode.trim())
                .orElseThrow(() -> notFound("Country"));
        return stateRepository.findByCountryIdAndIsDeletedFalseOrderByNameAsc(country.getCountryId())
                .stream()
                .map(this::toState)
                .toList();
    }

    @Transactional
    public StateResponse createState(StateRequest request, UUID actorId) {
        SysCountry country = countryRepository
                .findByIsoCodeIgnoreCaseAndIsDeletedFalse(request.countryCode().trim())
                .orElseThrow(() -> new BusinessException(
                        HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Unknown country code"));
        String code = request.code().trim().toUpperCase(Locale.ROOT);
        if (stateRepository.existsByCountryIdAndCodeIgnoreCaseAndIsDeletedFalse(
                country.getCountryId(), code)) {
            throw conflict("STATE_ALREADY_EXISTS", "A state with this code already exists for the country");
        }
        SysState state = new SysState(
                country.getCountryId(),
                code,
                request.name().trim(),
                normalizeStateType(request.stateType()),
                actorId);
        stateRepository.saveAndFlush(state);
        return toState(state);
    }

    @Transactional
    public StateResponse updateState(UUID stateId, StateRequest request, UUID actorId) {
        SysState state = stateRepository.findByStateIdAndIsDeletedFalse(stateId)
                .orElseThrow(() -> notFound("State"));
        state.update(
                request.code().trim().toUpperCase(Locale.ROOT),
                request.name().trim(),
                normalizeStateType(request.stateType()),
                true,
                actorId);
        stateRepository.saveAndFlush(state);
        return toState(state);
    }

    private String normalizeStateType(String stateType) {
        if (stateType == null || stateType.isBlank()) {
            return "STATE";
        }
        return stateType.trim().toUpperCase(Locale.ROOT);
    }

    @Transactional(readOnly = true)
    public List<CityResponse> listCities(UUID stateId) {
        List<SysCity> cities = stateId == null
                ? cityRepository.findAll().stream()
                        .filter(city -> !city.isDeleted())
                        .toList()
                : cityRepository.findByStateIdAndIsDeletedFalseOrderByNameAsc(stateId);
        return cities.stream().map(this::toCity).toList();
    }

    @Transactional
    public CityResponse createCity(CityRequest request, UUID actorId) {
        SysState state = stateRepository.findByStateIdAndIsDeletedFalse(request.stateId())
                .orElseThrow(() -> new BusinessException(
                        HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Unknown state"));
        String name = request.name().trim();
        if (cityRepository.existsByStateIdAndNameIgnoreCaseAndIsDeletedFalse(state.getStateId(), name)) {
            throw conflict("CITY_ALREADY_EXISTS", "A city with this name already exists in the state");
        }
        SysCity city = new SysCity(state.getStateId(), name, normalizePin(request.pinCode()), actorId);
        cityRepository.saveAndFlush(city);
        return toCity(city);
    }

    @Transactional
    public CityResponse updateCity(UUID cityId, CityRequest request, UUID actorId) {
        SysCity city = cityRepository.findById(cityId)
                .orElseThrow(() -> notFound("City"));
        String name = request.name().trim();
        boolean renamed = !name.equalsIgnoreCase(city.getName());
        if (renamed && cityRepository.existsByStateIdAndNameIgnoreCaseAndIsDeletedFalse(
                city.getStateId(), name)) {
            throw conflict("CITY_ALREADY_EXISTS", "A city with this name already exists in the state");
        }
        city.update(name, normalizePin(request.pinCode()), city.isActive(), actorId);
        cityRepository.saveAndFlush(city);
        return toCity(city);
    }

    private String normalizePin(String pinCode) {
        if (pinCode == null || pinCode.isBlank()) {
            return null;
        }
        return pinCode.trim();
    }

    // ------------------------------------------------------------------
    // Simple read-only reference lists
    // ------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<CurrencyResponse> listCurrencies() {
        return currencyRepository.findAllByIsDeletedFalseOrderByIsoCodeAsc().stream()
                .map(currency -> new CurrencyResponse(
                        currency.getIsoCode(),
                        currency.getName(),
                        currency.getSymbol(),
                        currency.getDecimalDigits(),
                        currency.isDefault()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<TimezoneResponse> listTimezones() {
        return timezoneRepository.findAllByIsDeletedFalseOrderByZoneNameAsc().stream()
                .map(zone -> new TimezoneResponse(
                        zone.getZoneName(),
                        zone.getDisplayName(),
                        zone.getUtcOffset(),
                        zone.isDstFlag(),
                        zone.isDefault()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<DateFormatResponse> listDateFormats() {
        return dateFormatRepository.findAllByIsDeletedFalseOrderByCodeAsc().stream()
                .map(format -> new DateFormatResponse(
                        format.getCode(),
                        format.getPattern(),
                        format.getExample(),
                        format.isDefault()))
                .toList();
    }

    // ------------------------------------------------------------------
    // Coded masters
    // ------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<MasterResponse> listEmploymentTypes() {
        return employmentTypeRepository.findAllByIsDeletedFalseOrderBySortOrderAsc().stream()
                .map(type -> toMaster(type.getEmploymentTypeId(), type, type.getDescription()))
                .toList();
    }

    @Transactional
    public MasterResponse createEmploymentType(MasterRequest request, UUID actorId) {
        requireUniqueCode(employmentTypeRepository.existsByCodeIgnoreCaseAndIsDeletedFalse(request.code()), "Employment type");
        SysEmploymentType type = new SysEmploymentType(
                normalizeCode(request.code()), request.name().trim(),
                request.description(), 100, actorId);
        employmentTypeRepository.saveAndFlush(type);
        return toMaster(type.getEmploymentTypeId(), type, type.getDescription());
    }

    @Transactional
    public MasterResponse updateEmploymentType(UUID id, MasterRequest request, UUID actorId) {
        SysEmploymentType type = employmentTypeRepository.findById(id)
                .orElseThrow(() -> notFound("Employment type"));
        type.update(normalizeCode(request.code()), request.name().trim(), request.description(),
                100, request.active() == null || request.active(), actorId);
        employmentTypeRepository.saveAndFlush(type);
        return toMaster(type.getEmploymentTypeId(), type, type.getDescription());
    }

    @Transactional(readOnly = true)
    public List<MasterResponse> listDocumentCategories() {
        return documentCategoryRepository.findAllByIsDeletedFalseOrderBySortOrderAsc().stream()
                .map(category -> toMaster(
                        category.getDocumentCategoryId(), category, category.getDescription()))
                .toList();
    }

    @Transactional
    public MasterResponse createDocumentCategory(MasterRequest request, UUID actorId) {
        requireUniqueCode(documentCategoryRepository
                .existsByCodeIgnoreCaseAndIsDeletedFalse(request.code()), "Document category");
        SysDocumentCategory category = new SysDocumentCategory(
                normalizeCode(request.code()), request.name().trim(),
                request.description(), 100, actorId);
        documentCategoryRepository.saveAndFlush(category);
        return toMaster(category.getDocumentCategoryId(), category, category.getDescription());
    }

    @Transactional
    public MasterResponse updateDocumentCategory(UUID id, MasterRequest request, UUID actorId) {
        SysDocumentCategory category = documentCategoryRepository.findById(id)
                .orElseThrow(() -> notFound("Document category"));
        category.update(normalizeCode(request.code()), request.name().trim(),
                request.description(), 100, request.active() == null || request.active(), actorId);
        documentCategoryRepository.saveAndFlush(category);
        return toMaster(category.getDocumentCategoryId(), category, category.getDescription());
    }

    @Transactional(readOnly = true)
    public List<MasterResponse> listGenders() {
        return genderRepository.findAllByIsDeletedFalseOrderBySortOrderAsc().stream()
                .map(gender -> toMaster(gender.getGenderId(), gender, null))
                .toList();
    }

    @Transactional
    public MasterResponse createGender(MasterRequest request, UUID actorId) {
        requireUniqueCode(genderRepository.existsByCodeIgnoreCaseAndIsDeletedFalse(request.code()), "Gender");
        SysGender gender = new SysGender(normalizeCode(request.code()), request.name().trim(), 100, actorId);
        genderRepository.saveAndFlush(gender);
        return toMaster(gender.getGenderId(), gender, null);
    }

    @Transactional
    public MasterResponse updateGender(UUID id, MasterRequest request, UUID actorId) {
        SysGender gender = genderRepository.findById(id)
                .orElseThrow(() -> notFound("Gender"));
        gender.update(normalizeCode(request.code()), request.name().trim(), 100,
                request.active() == null || request.active(), actorId);
        genderRepository.saveAndFlush(gender);
        return toMaster(gender.getGenderId(), gender, null);
    }

    @Transactional(readOnly = true)
    public List<MasterResponse> listMaritalStatuses() {
        return maritalStatusRepository.findAllByIsDeletedFalseOrderBySortOrderAsc().stream()
                .map(status -> toMaster(status.getMaritalStatusId(), status, null))
                .toList();
    }

    @Transactional
    public MasterResponse createMaritalStatus(MasterRequest request, UUID actorId) {
        requireUniqueCode(maritalStatusRepository.existsByCodeIgnoreCaseAndIsDeletedFalse(request.code()), "Marital status");
        SysMaritalStatus status = new SysMaritalStatus(
                normalizeCode(request.code()), request.name().trim(), 100, actorId);
        maritalStatusRepository.saveAndFlush(status);
        return toMaster(status.getMaritalStatusId(), status, null);
    }

    @Transactional
    public MasterResponse updateMaritalStatus(UUID id, MasterRequest request, UUID actorId) {
        SysMaritalStatus status = maritalStatusRepository.findById(id)
                .orElseThrow(() -> notFound("Marital status"));
        status.update(normalizeCode(request.code()), request.name().trim(), 100,
                request.active() == null || request.active(), actorId);
        maritalStatusRepository.saveAndFlush(status);
        return toMaster(status.getMaritalStatusId(), status, null);
    }

    @Transactional(readOnly = true)
    public List<MasterResponse> listLeaveCategories() {
        return leaveCategoryRepository.findAllByIsDeletedFalseOrderBySortOrderAsc().stream()
                .map(category -> toMaster(
                        category.getLeaveCategoryId(), category, category.getDescription()))
                .toList();
    }

    @Transactional
    public MasterResponse createLeaveCategory(LeaveCategoryRequest request, UUID actorId) {
        requireUniqueCode(leaveCategoryRepository.existsByCodeIgnoreCaseAndIsDeletedFalse(request.code()), "Leave category");
        SysLeaveCategory category = new SysLeaveCategory(
                normalizeCode(request.code()),
                request.name().trim(),
                request.description(),
                request.paid() == null || request.paid(),
                Boolean.TRUE.equals(request.statutory()),
                100,
                actorId);
        leaveCategoryRepository.saveAndFlush(category);
        return toMaster(category.getLeaveCategoryId(), category, category.getDescription());
    }

    @Transactional
    public MasterResponse updateLeaveCategory(UUID id, LeaveCategoryRequest request, UUID actorId) {
        SysLeaveCategory category = leaveCategoryRepository.findById(id)
                .orElseThrow(() -> notFound("Leave category"));
        category.update(
                normalizeCode(request.code()),
                request.name().trim(),
                request.description(),
                request.paid() == null || request.paid(),
                Boolean.TRUE.equals(request.statutory()),
                100,
                request.active() == null || request.active(),
                actorId);
        leaveCategoryRepository.saveAndFlush(category);
        return toMaster(category.getLeaveCategoryId(), category, category.getDescription());
    }

    @Transactional(readOnly = true)
    public List<MasterResponse> listPunchTypes() {
        return punchTypeRepository.findAllByIsDeletedFalseOrderBySortOrderAsc().stream()
                .map(type -> toMaster(type.getPunchTypeId(), type, type.getDescription()))
                .toList();
    }

    @Transactional
    public MasterResponse createPunchType(MasterRequest request, UUID actorId) {
        requireUniqueCode(punchTypeRepository.existsByCodeIgnoreCaseAndIsDeletedFalse(request.code()), "Punch type");
        SysPunchType type = new SysPunchType(
                normalizeCode(request.code()), request.name().trim(), request.description(), 100, actorId);
        punchTypeRepository.saveAndFlush(type);
        return toMaster(type.getPunchTypeId(), type, type.getDescription());
    }

    @Transactional
    public MasterResponse updatePunchType(UUID id, MasterRequest request, UUID actorId) {
        SysPunchType type = punchTypeRepository.findById(id)
                .orElseThrow(() -> notFound("Punch type"));
        type.update(normalizeCode(request.code()), request.name().trim(), request.description(),
                100, request.active() == null || request.active(), actorId);
        punchTypeRepository.saveAndFlush(type);
        return toMaster(type.getPunchTypeId(), type, type.getDescription());
    }

    @Transactional(readOnly = true)
    public List<MasterResponse> listAttendanceStatuses() {
        return attendanceStatusRepository.findAllByIsDeletedFalseOrderBySortOrderAsc().stream()
                .map(status -> toMaster(status.getAttendanceStatusId(), status, null))
                .toList();
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    private MasterResponse toMaster(UUID id, CodedMasterEntity entity, String description) {
        return new MasterResponse(id, entity.getCode(), entity.getName(), description, entity.isActive());
    }

    private CountryResponse toCountry(SysCountry country) {
        return new CountryResponse(
                country.getCountryId(),
                country.getIsoCode(),
                country.getIso3Code(),
                country.getName(),
                country.isDefault(),
                country.isActive());
    }

    private StateResponse toState(SysState state) {
        String countryCode = countryRepository.findById(state.getCountryId())
                .map(SysCountry::getIsoCode)
                .orElse(null);
        return new StateResponse(
                state.getStateId(),
                state.getCountryId(),
                countryCode,
                state.getCode(),
                state.getName(),
                state.getStateType(),
                state.isActive());
    }

    private CityResponse toCity(SysCity city) {
        String stateName = stateRepository.findById(city.getStateId())
                .map(SysState::getName)
                .orElse(null);
        return new CityResponse(
                city.getCityId(),
                city.getStateId(),
                stateName,
                city.getName(),
                city.getPinCode(),
                city.isActive());
    }

    private String normalizeCode(String code) {
        return code.trim().toUpperCase(Locale.ROOT);
    }

    private void requireUniqueCode(boolean exists, String label) {
        if (exists) {
            throw conflict("CODE_ALREADY_EXISTS", label + " code already exists");
        }
    }

    private BusinessException conflict(String code, String message) {
        return new BusinessException(HttpStatus.CONFLICT, code, message);
    }

    private BusinessException notFound(String label) {
        return new BusinessException(HttpStatus.NOT_FOUND, "NOT_FOUND", label + " was not found");
    }
}

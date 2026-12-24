package com.vrevium.hris.emp.mapper;

import com.vrevium.hris.emp.dto.EmployeeAddressResponse;
import com.vrevium.hris.emp.dto.EmployeeContactResponse;
import com.vrevium.hris.emp.dto.EmployeeDetailResponse;
import com.vrevium.hris.emp.dto.EmployeeDocumentResponse;
import com.vrevium.hris.emp.dto.EmployeeHistoryResponse;
import com.vrevium.hris.emp.dto.EmployeeSummaryResponse;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.entity.EmployeeAddress;
import com.vrevium.hris.emp.entity.EmployeeContact;
import com.vrevium.hris.emp.entity.EmployeeDocument;
import com.vrevium.hris.emp.entity.EmployeeHistory;

import java.util.Map;
import java.util.UUID;

public final class EmpMapper {

    private EmpMapper() {
    }

    public record LookupNames(
            UUID departmentId,
            String departmentName,
            UUID designationId,
            String designationName,
            UUID reportingManagerId,
            String reportingManagerName,
            UUID employmentTypeId,
            String employmentTypeName,
            UUID workLocationId,
            String workLocationName,
            UUID branchId,
            String branchName,
            String genderCode,
            String genderName,
            String maritalStatusCode,
            String maritalStatusName,
            UUID employeeCategoryId,
            String employeeCategoryCode,
            String employeeCategoryName
    ) {
        public static LookupNames empty() {
            return new LookupNames(
                    null, null, null, null, null, null, null, null, null, null, null, null,
                    null, null, null, null, null, null, null);
        }
    }

    public static EmployeeSummaryResponse toSummary(Employee employee, LookupNames names) {
        return new EmployeeSummaryResponse(
                employee.getEmployeeId(),
                employee.getEmployeeCode(),
                employee.getFirstName(),
                employee.getMiddleName(),
                employee.getLastName(),
                employee.getOfficialEmail(),
                employee.getDateOfJoining(),
                employee.getDepartmentId(),
                names.departmentName(),
                employee.getDesignationId(),
                names.designationName(),
                employee.getWorkLocationId(),
                names.workLocationName(),
                names.branchId(),
                names.branchName(),
                employee.getReportingManagerId(),
                names.reportingManagerName(),
                employee.getEmploymentStatus(),
                employee.getProfilePhotoUrl(),
                employee.isActive(),
                employee.getCreatedAt(),
                employee.getUpdatedAt(),
                names.employeeCategoryId(),
                names.employeeCategoryCode(),
                names.employeeCategoryName());
    }

    public static EmployeeDetailResponse toDetail(Employee employee, LookupNames names) {
        return toDetail(employee, names, Map.of());
    }

    public static EmployeeDetailResponse toDetail(
            Employee employee, LookupNames names, Map<String, String> customFields) {
        return new EmployeeDetailResponse(
                employee.getEmployeeId(),
                employee.getEmployeeCode(),
                employee.getFirstName(),
                employee.getMiddleName(),
                employee.getLastName(),
                employee.getDateOfBirth(),
                employee.getGender(),
                employee.getGenderId(),
                names.genderCode(),
                names.genderName(),
                employee.getMaritalStatusId(),
                names.maritalStatusCode(),
                names.maritalStatusName(),
                employee.getPersonalEmail(),
                employee.getOfficialEmail(),
                employee.getContactNumber(),
                employee.getDateOfJoining(),
                employee.getDepartmentId(),
                names.departmentName(),
                employee.getDesignationId(),
                names.designationName(),
                employee.getReportingManagerId(),
                names.reportingManagerName(),
                employee.getEmploymentTypeId(),
                names.employmentTypeName(),
                employee.getWorkLocationId(),
                names.workLocationName(),
                names.branchId(),
                names.branchName(),
                employee.getEmploymentStatus(),
                employee.getQualification(),
                employee.getWorkExperienceYears(),
                employee.getProfilePhotoUrl(),
                employee.getTenantUserId(),
                employee.getTenantUserId() != null,
                employee.getProbationEndDate(),
                employee.getConfirmationDate(),
                employee.isActive(),
                employee.getCreatedAt(),
                employee.getUpdatedAt(),
                names.employeeCategoryId(),
                names.employeeCategoryCode(),
                names.employeeCategoryName(),
                customFields == null ? Map.of() : customFields);
    }

    public static EmployeeAddressResponse toResponse(EmployeeAddress address) {
        return new EmployeeAddressResponse(
                address.getEmployeeAddressId(),
                address.getEmployeeId(),
                address.getAddressType(),
                address.getAddressLine1(),
                address.getAddressLine2(),
                address.getCity(),
                address.getState(),
                address.getPinCode(),
                address.getCountry(),
                address.getCreatedAt(),
                address.getUpdatedAt());
    }

    public static EmployeeContactResponse toResponse(EmployeeContact contact) {
        return new EmployeeContactResponse(
                contact.getEmployeeContactId(),
                contact.getEmployeeId(),
                contact.getContactType(),
                contact.getContactValue(),
                contact.getContactName(),
                contact.getRelationship(),
                contact.getCreatedAt(),
                contact.getUpdatedAt());
    }

    public static EmployeeDocumentResponse toResponse(EmployeeDocument document) {
        return toResponse(document, null, null, null);
    }

    public static EmployeeDocumentResponse toResponse(
            EmployeeDocument document, String categoryCode, String categoryName) {
        return toResponse(document, categoryCode, categoryName, null);
    }

    public static EmployeeDocumentResponse toResponse(
            EmployeeDocument document,
            String categoryCode,
            String categoryName,
            com.vrevium.hris.emp.dto.EmployeeDocumentFileResponse file) {
        return new EmployeeDocumentResponse(
                document.getEmployeeDocumentId(),
                document.getEmployeeId(),
                document.getDocumentType(),
                document.getDocumentCategoryId(),
                categoryCode,
                categoryName,
                document.getDocumentName(),
                document.getDocumentUrl(),
                document.getIssuedDate(),
                document.getExpiryDate(),
                document.getCreatedAt(),
                document.getUpdatedAt(),
                file);
    }

    public static EmployeeHistoryResponse toResponse(EmployeeHistory history) {
        return new EmployeeHistoryResponse(
                history.getEmployeeHistoryId(),
                history.getEmployeeId(),
                history.getChangeType(),
                history.getOldValue(),
                history.getNewValue(),
                history.getEffectiveFrom(),
                history.getChangedBy(),
                history.getChangeReason());
    }
}

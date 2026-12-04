package com.vrevium.hris.emp.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record EmployeeDocumentRequest(
        @NotBlank @Size(max = 50) String documentType,
        @NotBlank @Size(max = 200) String documentName,
        @NotBlank @Size(max = 500) String documentUrl,
        LocalDate issuedDate,
        LocalDate expiryDate
) {
}

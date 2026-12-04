package com.vrevium.hris.emp.service;

import com.vrevium.hris.emp.dto.EmployeeDetailResponse;
import com.vrevium.hris.emp.dto.EmployeeSummaryResponse;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.mapper.EmpMapper;
import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.org.entity.Branch;
import com.vrevium.hris.org.entity.Department;
import com.vrevium.hris.org.entity.Designation;
import com.vrevium.hris.org.entity.EmploymentType;
import com.vrevium.hris.org.entity.WorkLocation;
import com.vrevium.hris.org.repository.BranchRepository;
import com.vrevium.hris.org.repository.DepartmentRepository;
import com.vrevium.hris.org.repository.DesignationRepository;
import com.vrevium.hris.org.repository.EmploymentTypeRepository;
import com.vrevium.hris.org.repository.WorkLocationRepository;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Resolves display names for the employee list and detail responses in a
 * bounded number of queries so a page of employees does not cause N+1 reads.
 */
@Component
public class EmployeeViewAssembler {

    private final EmployeeRepository employeeRepository;
    private final DepartmentRepository departmentRepository;
    private final DesignationRepository designationRepository;
    private final EmploymentTypeRepository employmentTypeRepository;
    private final WorkLocationRepository workLocationRepository;
    private final BranchRepository branchRepository;

    public EmployeeViewAssembler(
            EmployeeRepository employeeRepository,
            DepartmentRepository departmentRepository,
            DesignationRepository designationRepository,
            EmploymentTypeRepository employmentTypeRepository,
            WorkLocationRepository workLocationRepository,
            BranchRepository branchRepository) {
        this.employeeRepository = employeeRepository;
        this.departmentRepository = departmentRepository;
        this.designationRepository = designationRepository;
        this.employmentTypeRepository = employmentTypeRepository;
        this.workLocationRepository = workLocationRepository;
        this.branchRepository = branchRepository;
    }

    public EmployeeSummaryResponse toSummary(Employee employee) {
        return EmpMapper.toSummary(employee, lookup(employee, contextFor(Set.of(employee))));
    }

    public java.util.List<EmployeeSummaryResponse> toSummaries(Collection<Employee> employees) {
        LookupContext context = contextFor(employees);
        return employees.stream()
                .map(employee -> EmpMapper.toSummary(employee, lookup(employee, context)))
                .toList();
    }

    public EmployeeDetailResponse toDetail(Employee employee) {
        return EmpMapper.toDetail(employee, lookup(employee, contextFor(Set.of(employee))));
    }

    private EmpMapper.LookupNames lookup(Employee employee, LookupContext context) {
        WorkLocation location = context.workLocations().get(employee.getWorkLocationId());
        UUID branchId = location == null ? null : location.getBranchId();
        Branch branch = branchId == null ? null : context.branches().get(branchId);
        Employee manager = context.employees().get(employee.getReportingManagerId());

        return new EmpMapper.LookupNames(
                employee.getDepartmentId(),
                name(context.departments().get(employee.getDepartmentId()), Department::getDepartmentName),
                employee.getDesignationId(),
                name(context.designations().get(employee.getDesignationId()), Designation::getDesignationName),
                employee.getReportingManagerId(),
                manager == null ? null : manager.getFirstName() + " " + manager.getLastName(),
                employee.getEmploymentTypeId(),
                name(context.employmentTypes().get(employee.getEmploymentTypeId()), EmploymentType::getEmploymentTypeName),
                employee.getWorkLocationId(),
                location == null ? null : location.getWorkLocationName(),
                branchId,
                branch == null ? null : branch.getBranchName());
    }

    private LookupContext contextFor(Collection<Employee> employees) {
        Set<UUID> employeeIds = employees.stream()
                .map(Employee::getEmployeeId)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        Set<UUID> departmentIds = ids(employees, Employee::getDepartmentId);
        Set<UUID> designationIds = ids(employees, Employee::getDesignationId);
        Set<UUID> employmentTypeIds = ids(employees, Employee::getEmploymentTypeId);
        Set<UUID> locationIds = ids(employees, Employee::getWorkLocationId);
        Set<UUID> managerIds = ids(employees, Employee::getReportingManagerId);

        Map<UUID, Department> departments = departmentRepository.findAllById(departmentIds).stream()
                .filter(department -> !department.isDeleted())
                .collect(Collectors.toMap(Department::getDepartmentId, Function.identity()));
        Map<UUID, Designation> designations = designationRepository.findAllById(designationIds).stream()
                .filter(designation -> !designation.isDeleted())
                .collect(Collectors.toMap(Designation::getDesignationId, Function.identity()));
        Map<UUID, EmploymentType> employmentTypes = employmentTypeRepository.findAllById(employmentTypeIds).stream()
                .filter(employmentType -> !employmentType.isDeleted())
                .collect(Collectors.toMap(EmploymentType::getEmploymentTypeId, Function.identity()));
        Map<UUID, WorkLocation> locations = workLocationRepository.findAllById(locationIds).stream()
                .filter(location -> !location.isDeleted())
                .collect(Collectors.toMap(WorkLocation::getWorkLocationId, Function.identity()));
        Set<UUID> branchIds = locations.values().stream()
                .map(WorkLocation::getBranchId)
                .filter(Objects::nonNull)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        Map<UUID, Branch> branches = branchRepository.findAllById(branchIds).stream()
                .filter(branch -> !branch.isDeleted())
                .collect(Collectors.toMap(Branch::getBranchId, Function.identity()));

        Set<UUID> missingManagerIds = new LinkedHashSet<>(managerIds);
        missingManagerIds.removeAll(employeeIds);
        Map<UUID, Employee> employeeMap = new HashMap<>();
        for (Employee employee : employees) {
            employeeMap.put(employee.getEmployeeId(), employee);
        }
        if (!missingManagerIds.isEmpty()) {
            for (Employee manager : employeeRepository.findActiveByIds(missingManagerIds)) {
                employeeMap.put(manager.getEmployeeId(), manager);
            }
        }

        return new LookupContext(
                departments, designations, employmentTypes, locations, branches, employeeMap);
    }

    private static Set<UUID> ids(Collection<Employee> employees, Function<Employee, UUID> extractor) {
        return employees.stream()
                .map(extractor)
                .filter(Objects::nonNull)
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    private static <T> String name(T value, Function<T, String> extractor) {
        return value == null ? null : extractor.apply(value);
    }

    private record LookupContext(
            Map<UUID, Department> departments,
            Map<UUID, Designation> designations,
            Map<UUID, EmploymentType> employmentTypes,
            Map<UUID, WorkLocation> workLocations,
            Map<UUID, Branch> branches,
            Map<UUID, Employee> employees) {
    }
}

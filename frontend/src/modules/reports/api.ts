import { api } from '../../services/api'
import type { ReportCatalogueItem, ReportQuery, ReportResponse } from './types'

export async function fetchReportCatalogue(): Promise<ReportCatalogueItem[]> {
  const response = await api.get<ReportCatalogueItem[]>('/reports')
  return response.data
}

export async function fetchReport(
  code: string,
  params: ReportQuery
): Promise<ReportResponse> {
  const response = await api.get<ReportResponse>(`/reports/${code}`, { params })
  return response.data
}

export async function downloadReportExport(
  code: string,
  params: ReportQuery & { format: 'csv' | 'xlsx' }
): Promise<Blob> {
  const response = await api.get<Blob>(`/reports/${code}/export`, {
    params,
    responseType: 'blob',
  })
  return response.data
}

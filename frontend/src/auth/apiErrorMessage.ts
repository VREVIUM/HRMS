import { isAxiosError } from 'axios'

interface ApiErrorBody {
  code?: string
  message?: string
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError(error)) {
    const body = error.response?.data as ApiErrorBody | undefined
    if (body?.message) {
      return body.message
    }
    if (error.response?.status === 423) {
      return 'Account locked due to too many failed login attempts. Try again in 30 minutes.'
    }
    if (error.response?.status === 401) {
      return 'Invalid email or password'
    }
  }
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}

import { formatTenantTimestamp } from '../dashboard/components/dashboardFormat'

export function formatNotificationTime(value: string | null | undefined): string {
  return formatTenantTimestamp(value)
}

/** Notification action URLs are stored relative to the dashboard shell. */
export function notificationHref(actionUrl: string | null | undefined): string | null {
  if (!actionUrl) {
    return null
  }
  if (actionUrl.startsWith('/dashboard')) {
    return actionUrl
  }
  return `/dashboard${actionUrl.startsWith('/') ? '' : '/'}${actionUrl}`
}

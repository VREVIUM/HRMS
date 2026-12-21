export interface NotificationItem {
  notificationId: string
  templateCode: string
  title: string
  body: string
  entityType: string | null
  entityId: string | null
  actionUrl: string | null
  read: boolean
  readAt: string | null
  createdAt: string
}

export interface UnreadCount {
  unreadCount: number
}

export interface SortableNotification {
  id: string;
  read: boolean;
  createdAt: string;
}

/**
 * Canonical global Bell ordering across ALL notification types (version, extension,
 * Profile Coach, system):
 * 1. Unread notifications ALWAYS appear before read notifications.
 * 2. Within the same read state, newest timestamp (createdAt) appears first.
 */
export function sortUnifiedNotifications<T extends SortableNotification>(
  list: readonly T[],
): T[] {
  return [...list].sort((a, b) => {
    if (a.read !== b.read) {
      return a.read ? 1 : -1;
    }
    const timeA = Date.parse(a.createdAt) || 0;
    const timeB = Date.parse(b.createdAt) || 0;
    return timeB - timeA;
  });
}

import { useState, useEffect, useCallback, useRef } from "react";
import { Bell, BookOpen, CalendarDays, Clock, FileText, Info, Megaphone, MessageCircle, NotebookPen, UserPlus, Users, Video, X } from "lucide-react";
import notificationApi from "../utils/notificationApi";
import { getApiBaseUrl } from "../utils/apiClient";
import { Button, EmptyState, IconButton, Notice, Spinner } from "./ui";

const ICONS = {
    course_published: BookOpen,
    course_updated: BookOpen,
    content_added: BookOpen,
    enrollment_success: BookOpen,
    new_enrollment: UserPlus,
    video_uploaded: Video,
    video_processed: Video,
    document_uploaded: FileText,
    system_announcement: Megaphone,
    reminder: Clock,
    assignment: NotebookPen,
    discussion: MessageCircle,
    live_class: CalendarDays,
    family: Users,
};

const NotificationSection = ({ isOpen, onClose }) => {
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const eventSourceRef = useRef(null);

    // Fetch notifications from API
    const fetchNotifications = useCallback(async () => {
        if (!isOpen) return;

        try {
            setLoading(true);
            setError(null);
            const response = await notificationApi.getNotifications({ limit: 50 });
            setNotifications(response.data || []);
            setUnreadCount(response.unreadCount || 0);
        } catch (err) {
            console.error("Failed to fetch notifications:", err);
            setError("Failed to load notifications");
        } finally {
            setLoading(false);
        }
    }, [isOpen]);

    // Setup SSE connection for real-time updates
    useEffect(() => {
        if (isOpen && !eventSourceRef.current) {
            try {
                const baseUrl = getApiBaseUrl();
                const eventSource = notificationApi.createSSEConnection(baseUrl);

                eventSource.onmessage = (event) => {
                    try {
                        const data = JSON.parse(event.data);

                        if (data.type === 'new_notification') {
                            // Add new notification to the top of the list
                            setNotifications(prev => [data.notification, ...prev]);
                            setUnreadCount(data.unreadCount);
                        } else if (data.type === 'notification_read') {
                            // Update the read status
                            setNotifications(prev =>
                                prev.map(n => n.id === data.notification.id ? data.notification : n)
                            );
                            setUnreadCount(data.unreadCount);
                        } else if (data.type === 'all_read') {
                            // Mark all as read
                            setNotifications(prev =>
                                prev.map(n => ({ ...n, isRead: true, readAt: new Date().toISOString() }))
                            );
                            setUnreadCount(0);
                        }
                    } catch {
                        // Ignore heartbeat messages and parse errors
                    }
                };

                eventSource.onerror = () => {
                    // SSE connection error - will auto-reconnect
                    console.log("SSE connection error, will retry...");
                };

                eventSourceRef.current = eventSource;
            } catch (err) {
                console.error("Failed to setup SSE:", err);
            }
        }

        return () => {
            if (eventSourceRef.current) {
                eventSourceRef.current.close();
                eventSourceRef.current = null;
            }
        };
    }, [isOpen]);

    // Fetch notifications when panel opens
    useEffect(() => {
        if (isOpen) {
            fetchNotifications();
        }
    }, [isOpen, fetchNotifications]);

    const formatTime = (dateString) => {
        const date = new Date(dateString);
        const now = new Date();
        const diffMs = now - date;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) return "Just now";
        if (diffMins < 60) return `${diffMins} min ago`;
        if (diffHours < 24) return `${diffHours} hr ago`;
        if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
        return date.toLocaleDateString();
    };

    const handleNotificationClick = async (notification) => {
        if (!notification.isRead) {
            try {
                await notificationApi.markAsRead(notification.id);
                setNotifications(prev =>
                    prev.map(n => n.id === notification.id ? { ...n, isRead: true, readAt: new Date().toISOString() } : n)
                );
                setUnreadCount(prev => Math.max(0, prev - 1));
            } catch (err) {
                console.error("Failed to mark as read:", err);
            }
        }
    };

    const markAllAsRead = async () => {
        try {
            await notificationApi.markAllAsRead();
            setNotifications(prev =>
                prev.map(n => ({ ...n, isRead: true, readAt: new Date().toISOString() }))
            );
            setUnreadCount(0);
        } catch (err) {
            console.error("Failed to mark all as read:", err);
        }
    };

    useEffect(() => {
        if (!isOpen) return undefined;
        const onKey = (event) => event.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return (
        <>
            <div className="fixed inset-0 z-50 bg-slate-950/40" onClick={onClose} aria-hidden="true" />
            <section role="dialog" aria-label="Notifications" className="fixed inset-y-0 right-0 z-50 w-full max-w-sm flex flex-col bg-surface border-l border-line shadow-2xl animate-enter">
                <header className="flex items-center gap-1 h-15 pl-5 pr-3 shrink-0 border-b border-line">
                    <h2 className="flex-1 text-base font-semibold text-slate-900">
                        Notifications
                        {unreadCount > 0 && <span className="ml-2 text-sm font-normal text-slate-500">{unreadCount} unread</span>}
                    </h2>
                    {unreadCount > 0 && <Button variant="ghost" size="sm" onClick={markAllAsRead}>Mark all read</Button>}
                    <IconButton label="Close" icon={X} onClick={onClose} autoFocus />
                </header>
                <div className="flex-1 overflow-y-auto">
                    {loading && notifications.length === 0 && <Spinner label="Loading notifications" />}
                    {error && (
                        <div className="p-5">
                            <Notice action={<button onClick={fetchNotifications} className="font-semibold underline">Try again</button>}>{error}</Notice>
                        </div>
                    )}
                    {!loading && !error && notifications.length === 0 && (
                        <EmptyState icon={Bell} title="You are up to date" description="News about your courses, classes and questions appears here." className="pt-24" />
                    )}
                    <ul className="divide-y divide-line">
                        {notifications.map((n) => {
                            const Icon = ICONS[n.type] || Info;
                            return (
                                <li key={n.id}>
                                    <button onClick={() => handleNotificationClick(n)} className="w-full flex gap-3.5 px-5 py-4 text-left hover:bg-slate-50 transition-colors">
                                        <span className={`grid place-items-center w-8 h-8 shrink-0 rounded-lg ${n.isRead ? "bg-slate-100 text-slate-500" : "bg-brand-50 text-brand-700"}`}><Icon className="w-4 h-4" aria-hidden="true" /></span>
                                        <span className="flex-1 min-w-0">
                                            <span className="flex items-baseline justify-between gap-3">
                                                <span className={`text-sm truncate ${n.isRead ? "text-slate-700" : "font-semibold text-slate-900"}`}>{n.title}</span>
                                                <span className="shrink-0 text-xs text-slate-500">{formatTime(n.createdAt)}</span>
                                            </span>
                                            <span className="block mt-0.5 text-sm text-slate-500">{n.message}</span>
                                        </span>
                                        {!n.isRead && <span className="w-2 h-2 mt-1.5 rounded-full bg-brand-500 shrink-0"><span className="sr-only">Unread</span></span>}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            </section>
        </>
    );
};

export default NotificationSection;

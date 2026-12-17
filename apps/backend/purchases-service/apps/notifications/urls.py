from django.urls import path

from apps.notifications.views import (
    MarkAllNotificationsReadView,
    MarkNotificationReadView,
    MyNotificationsView,
    NotificationStreamView,
)

urlpatterns = [
    path("me/notifications", MyNotificationsView.as_view(), name="my-notifications"),
    path(
        "me/notifications/read-all",
        MarkAllNotificationsReadView.as_view(),
        name="my-notifications-read-all",
    ),
    path(
        "me/notifications/stream",
        NotificationStreamView.as_view(),
        name="my-notifications-stream",
    ),
    path(
        "me/notifications/<str:notification_id>/read",
        MarkNotificationReadView.as_view(),
        name="my-notification-read",
    ),
]

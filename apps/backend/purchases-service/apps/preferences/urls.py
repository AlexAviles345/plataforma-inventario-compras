from django.urls import path

from apps.preferences.views import MyPreferencesView

urlpatterns = [
    path("me/preferences", MyPreferencesView.as_view(), name="my-preferences"),
]

from django.urls import path

from logbook.views import LogbookView

urlpatterns = [
    path("logbook", LogbookView.as_view(), name="logbook"),
]

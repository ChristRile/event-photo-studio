from django.urls import path
from . import reservations, studio as api

urlpatterns = [
    path('management', reservations.management),
    path('management/<int:pk>', reservations.decide),
    path('calendar', reservations.calendar),
    path('session', api.session),
    path('events', api.events),
    path('events/<uuid:pk>', api.event),
    path('events/<uuid:pk>/<str:action>', api.host_action),
    path('guest/<uuid:pk>', api.guest),
    path('photo/<int:pk>', api.photo),
    path('album/<uuid:pk>', api.download),
]

from django.apps import AppConfig
from django.db.backends.signals import connection_created


def use_private_schema(sender, connection, **kwargs):
    # Set this on each session, including connections through the Supabase session pooler.
    if connection.vendor == 'postgresql':
        with connection.cursor() as cursor:
            cursor.execute('SET search_path TO afterglow')


class BookingsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'bookings'

    def ready(self):
        connection_created.connect(use_private_schema)

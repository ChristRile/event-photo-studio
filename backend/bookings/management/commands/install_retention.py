import re
from pathlib import Path

import psycopg
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

from bookings.storage import ALBUMS, ensure_private


class Command(BaseCommand):
    help = 'Configure private media cleanup in the connected Supabase project.'

    def handle(self, *args, **options):
        url = settings.SUPABASE_URL.rstrip('/')
        ref = connection.settings_dict['USER'].removeprefix('postgres.')
        if (connection.vendor != 'postgresql' or not re.fullmatch('[a-z0-9]+', ref)
                or url != f'https://{ref}.supabase.co'
                or not settings.SUPABASE_SECRET_KEY.startswith('sb_secret_')):
            raise CommandError('Verify the project URL, pooler username and backend secret.')
        ensure_private()
        ensure_private(create=True, bucket=ALBUMS)
        script = Path(__file__).resolve().parents[2].joinpath('retention.sql').read_text()
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT current_schema()")
            if cursor.fetchone()[0] != 'afterglow':
                raise CommandError('Expected private afterglow schema.')
            cursor.execute('CREATE EXTENSION IF NOT EXISTS pg_cron')
            cursor.execute('CREATE EXTENSION IF NOT EXISTS http WITH SCHEMA extensions')
            cursor.execute("SELECT id FROM vault.secrets WHERE name='afterglow_storage_cleanup'")
            existing = cursor.fetchone()
            # Use server-bound parameters outside Django debug query logging.
            with psycopg.Cursor(connection.connection) as vault:
                if existing:
                    vault.execute('SELECT vault.update_secret(%s, %s)',
                                  (existing[0], settings.SUPABASE_SECRET_KEY))
                else:
                    vault.execute("SELECT vault.create_secret(%s, 'afterglow_storage_cleanup')",
                                  (settings.SUPABASE_SECRET_KEY,))
            cursor.execute(script.replace('__PROJECT_ORIGIN__', url))
            cursor.execute("""SELECT cron.schedule('afterglow-expire-media', '* * * * *',
                            'SELECT afterglow.expire_media()')""")
        self.stdout.write('Installed afterglow-expire-media every minute.')

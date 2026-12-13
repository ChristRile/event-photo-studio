"""Private Supabase Storage access. Only Django handles the secret key."""
import json
import logging
import re
import uuid
from contextlib import closing
from http.client import HTTPSConnection, HTTPException

from django.conf import settings
from django.http import JsonResponse

BUCKET = 'afterglow-photos'
ALBUMS = 'afterglow-albums'
logger = logging.getLogger(__name__)


class StorageError(Exception):
    pass


class StorageErrors:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        return self.get_response(request)

    def process_exception(self, request, exception):
        if isinstance(exception, StorageError):
            return JsonResponse({'error': 'Private photo storage unavailable. Please retry.'}, status=503)


def enabled():
    return bool(settings.SUPABASE_URL or settings.SUPABASE_SECRET_KEY)


def call(method, path, data=None, mime='application/json'):
    url = settings.SUPABASE_URL.rstrip('/')
    key = settings.SUPABASE_SECRET_KEY
    if not re.fullmatch(r'https://[a-z0-9-]+\.supabase\.co', url) or not key:
        raise StorageError('Check SUPABASE_URL and SUPABASE_SECRET_KEY.')
    headers = {'apikey': key, 'Content-Type': mime}
    if key.startswith('eyJ'):
        headers['Authorization'] = 'Bearer ' + key
    try:
        with closing(HTTPSConnection(url[8:], timeout=25)) as conn:
            conn.request(method, '/storage/v1/' + path, body=data, headers=headers)
            response = conn.getresponse()
            body = response.read()
            if not 200 <= response.status < 300:
                raise StorageError(f'Storage returned HTTP {response.status}.')
            return body
    except (HTTPException, OSError) as exc:
        raise StorageError('Storage connection failed.') from exc


def ensure_private(create=False, bucket=BUCKET):
    if create:
        buckets = json.loads(call('GET', 'bucket'))
        if not any(b['id'] == bucket for b in buckets):
            call('POST', 'bucket', json.dumps({
                'id': bucket, 'name': bucket, 'public': False,
                'allowed_mime_types': ['application/pdf' if bucket == ALBUMS else 'image/jpeg'],
            }))
    if json.loads(call('GET', 'bucket/' + bucket)).get('public') is not False:
        raise StorageError('Photo bucket must be private.')


def read(key, bucket=BUCKET):
    return call('GET', 'object/authenticated/' + bucket + '/' + key)


def store_album(studio, data):
    from .models import Publication

    if not enabled():
        if settings.DATABASES['default']['ENGINE'].endswith('postgresql'):
            raise StorageError('Configure private storage before publishing.')
        return studio.publications.create(pdf=data)
    ensure_private(bucket=ALBUMS)
    album = Publication(studio=studio)
    album.object_key = f'{studio.pk}/{album.pk.hex}.pdf'
    call('POST', 'object/' + ALBUMS + '/' + album.object_key, data, 'application/pdf')
    try:
        album.save(force_insert=True)
    except Exception:
        call('DELETE', 'object/' + ALBUMS, json.dumps({'prefixes': [album.object_key]}))
        raise
    return album


def save_photos(roll, images):
    from .models import Photo

    if not enabled():
        if settings.DATABASES['default']['ENGINE'].endswith('postgresql'):
            raise StorageError('Configure private storage before accepting uploads.')
        Photo.objects.bulk_create([Photo(roll=roll, image=data) for data in images])
        return
    ensure_private()
    keys = []
    try:
        for data in images:
            key = f'{roll.studio_id}/{uuid.uuid4().hex}.jpg'
            keys.append(key)
            call('POST', 'object/' + BUCKET + '/' + key, data, 'image/jpeg')
        Photo.objects.bulk_create([Photo(roll=roll, object_key=key) for key in keys])
    except Exception:
        if keys:
            try:
                call('DELETE', 'object/' + BUCKET, json.dumps({'prefixes': keys}))
            except StorageError:
                logger.warning('Private photo cleanup failed for studio %s', roll.studio_id)
        raise

import json
from datetime import timedelta
from io import BytesIO
from zipfile import ZipFile

import qrcode
from PIL import Image, ImageOps
from django import forms
from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator as tokens
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.db import transaction, IntegrityError
from django.forms.models import model_to_dict
from django.http import JsonResponse, HttpResponse
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.utils.timezone import now
from django.views.decorators.http import require_http_methods, require_GET
from django.views.decorators.cache import never_cache

from .album import render_pdf
from .reservations import request_slot, role, state, HELD
from .storage import ALBUMS, read, save_photos, store_album
from .models import Studio, Roll, Photo, Publication


def error(message, status=400):
    return JsonResponse({'error': message}, status=status)


def deliver(address, subject, link):
    try:
        return bool(send_mail(subject, link, settings.DEFAULT_FROM_EMAIL, [address]))
    except OSError:
        return False


@never_cache
@require_http_methods(['GET', 'POST'])
def session(request):
    data = request.POST
    if request.method == 'POST':
        action = data.get('action')
        email = data.get('email', '').strip().lower()
        password = data.get('password', '')
        if action == 'logout':
            logout(request)
        elif action == 'forgot':
            user = User.objects.filter(username=email, email=email).first()
            if user:
                link = f'{settings.FRONTEND_URL}/reset/{user.pk}/{tokens.make_token(user)}'
                deliver(email, 'Reset your Afterglow password', link)
        else:
            try:
                if action == 'reset':
                    user = get_object_or_404(User, pk=int(data['uid']))
                    if not tokens.check_token(user, data['token']):
                        return error('Invalid or expired password link.')
                    validate_password(password, user)
                    user.set_password(password)
                    user.save()
                elif action == 'signup':
                    validate_email(email)
                    name = data.get('name', '').strip()
                    if not name or len(name) > 150 or len(email) > 150:
                        return error('Check your name and email.')
                    validate_password(password)
                    user = User.objects.create_user(email, email, password, first_name=name)
                else:
                    user = authenticate(request, username=email, password=password)
                    if not user:
                        return error('Check your email and password.')
                login(request, user)
            except ValidationError as exc:
                return error(exc.messages[0])
            except (IntegrityError, ValueError, KeyError):
                return error('Check your details or try logging in.')
    return JsonResponse({'csrf': get_token(request), 'name': request.user.get_username(), 'role': role(request.user)})


EVENT_LIMIT = 100
PHOTO_BYTES = 1_000_000


def compressed_photo(source):
    source.thumbnail((2400, 2400))
    image = ImageOps.exif_transpose(source).convert('RGB')
    image.info.clear()
    for quality in (90, 82, 74, 64, 55):
        buffer = BytesIO()
        image.save(buffer, 'JPEG', quality=quality, optimize=True)
        if buffer.tell() <= PHOTO_BYTES:
            return buffer.getvalue()
        if quality <= 74:
            image.thumbnail((image.width * 3 // 4, image.height * 3 // 4))
    raise ValueError('Image cannot fit the photo budget.')


class EventForm(forms.ModelForm):
    limit = forms.IntegerField(min_value=1, max_value=5)

    class Meta:
        model = Studio
        fields = ['title', 'date', 'start', 'end', 'location', 'limit', 'closed']


def details(event):
    data = model_to_dict(event, fields=EventForm.Meta.fields)
    item = event.reservation
    status = state(item) if item else 'pending'
    data['limit'] = min(event.limit, 5)
    return dict(data, id=event.pk, status=status, event_limit=EVENT_LIMIT,
                ends_at=item.ends_at if item else None, approved=bool(item and item.status in HELD),
                ended=event.closed or status == 'completed')


@never_cache
@require_http_methods(['GET', 'POST'])
def events(request):
    if not request.user.is_authenticated:
        return error('Log in first.', 401)
    if request.method == 'POST':
        return request_slot(request, EventForm)
    items = []
    for item in Studio.objects.select_related('reservation').filter(host=request.user).order_by('-date'):
        items.append(dict(details(item), guests=item.rolls.count(),
                          count=Photo.objects.filter(roll__studio=item).count(),
                          published=item.publications.exists()))
    return JsonResponse({'events': items, 'role': role(request.user)})


@never_cache
@require_http_methods(['GET', 'POST'])
def event(request, pk):
    if not request.user.is_authenticated:
        return error('Log in first.', 401)
    item = get_object_or_404(Studio, pk=pk, host=request.user)
    if details(item)['status'] == 'completed':
        if request.method == 'POST':
            return error('Event ended.', 410)
        return JsonResponse(dict(details(item), photos=[], guests=[], pages=[]))
    if request.method == 'POST':
        return request_slot(request, EventForm, item)
    return JsonResponse(dict(details(item), pages=item.pages,
                             guests=list(item.rolls.values('id', 'name', 'email')),
                             photos=list(Photo.objects.filter(roll__studio=item)
                                         .order_by('-id').values('id', 'roll_id'))))


def validate_pages(pages, item):
    if not isinstance(pages, list) or len(pages) > 500:
        return False
    allowed = set(Photo.objects.filter(roll__studio=item).values_list('id', flat=True))
    for page in pages:
        if (not isinstance(page, dict) or page.get('theme') not in ['Classic', 'Minimal', 'Pastel']
                or type(page.get('size')) is not int or not 1 <= page['size'] <= 4
                or not isinstance(page.get('ids'), list) or len(page['ids']) > page['size']
                or any(type(i) is not int or i not in allowed for i in page['ids'])):
            return False
    return True


@never_cache
@require_http_methods(['GET', 'POST'])
def host_action(request, pk, action):
    if not request.user.is_authenticated:
        return error('Log in first.', 401)
    item = get_object_or_404(Studio, pk=pk, host=request.user)
    if details(item)['status'] == 'completed':
        return error('Event ended. Only published album links remain available.', 410)
    if not details(item)['approved']:
        return error('Reservation approval required.', 403)
    buf = BytesIO()
    if action == 'qr':
        qrcode.make(f'{settings.FRONTEND_URL}/e/{pk}').save(buf, format='PNG')
        return HttpResponse(buf.getvalue(), content_type='image/png')
    if action == 'zip':
        with ZipFile(buf, 'w') as archive:
            for image in Photo.objects.filter(roll__studio=item).iterator(chunk_size=5):
                archive.writestr(f'photo-{image.pk}.jpg', image.content())
        if details(item)['status'] == 'completed':
            return error('Event ended.', 410)
        return HttpResponse(buf.getvalue(), content_type='application/zip')
    if action == 'pdf' and item.pages:
        data = render_pdf(item)
        if details(item)['status'] == 'completed':
            return error('Event ended.', 410)
        return HttpResponse(data, content_type='application/pdf')
    if request.method != 'POST':
        return error('Unknown action.')
    if action == 'draft':
        try:
            pages = json.loads(request.POST.get('pages', '[]'))
        except ValueError:
            return error('Invalid draft.')
        if not validate_pages(pages, item):
            return error('Invalid layout or photo.')
        with transaction.atomic():
            item = Studio.objects.select_for_update().get(pk=pk)
            if details(item)['status'] == 'completed':
                return error('Event ended.', 410)
            item.pages = pages
            item.save(update_fields=['pages'])
        return JsonResponse({'saved': True})
    if action != 'send' or not item.pages or any(not p['ids'] for p in item.pages):
        return error('Fill each page before sending.')
    recipients = set(request.POST.getlist('email'))
    if not 1 <= len(recipients) <= 200:
        return error('Choose 1 to 200 recipients.')
    try:
        for email in recipients:
            validate_email(email)
    except ValidationError:
        return error('Invalid recipient.')
    data = render_pdf(item)
    if details(item)['status'] == 'completed':
        return error('Event ended before publishing finished.', 410)
    publication = store_album(item, data)
    link = f'{settings.FRONTEND_URL}/api/studio/album/{publication.pk}'
    failed = [email for email in recipients if not deliver(
        email, 'Your Afterglow album', f'Download within 7 days: {link}')]
    return JsonResponse({'failed': failed, 'local': not settings.EMAIL_HOST})


@never_cache
@require_GET
def download(request, pk):
    album = Publication.objects.filter(pk=pk).first()
    if not album or now() >= album.created + timedelta(days=7):
        return HttpResponse('Album link expired. Contact your host for a new link.', status=410)
    return HttpResponse(read(album.object_key, ALBUMS) if album.object_key else album.pdf, content_type='application/pdf',
                        headers={'Content-Disposition': 'attachment; filename="afterglow.pdf"'})


@never_cache
@require_GET
def photo(request, pk):
    image = get_object_or_404(Photo.objects.select_related('roll__studio'), pk=pk)
    if (image.roll.studio.host_id != request.user.pk and
            request.session.get(str(image.roll.studio_id)) != str(image.roll.key)):
        return error('Private photo.', 403)
    if details(image.roll.studio)['status'] == 'completed':
        return error('Photo expired.', 410)
    return HttpResponse(image.content(), content_type='image/jpeg')


@never_cache
@require_http_methods(['GET', 'POST'])
@transaction.atomic
def guest(request, pk):
    item = get_object_or_404(Studio, pk=pk)
    info = details(item)
    if not info['approved']:
        return error('Invitations open after approval.', 403)
    if info['status'] == 'completed':
        if request.method == 'POST':
            return error('Event ended.', 410)
        return JsonResponse(dict(info, photos=[], remaining=0))
    roll = item.rolls.filter(key=request.session.get(str(pk))).first()
    if request.method == 'POST':
        if info['status'] == 'confirmed':
            return error('The event has not started yet.', 403)
        if info['ended']:
            return error('Event closed. Contact your host for the album.')
        name = roll.name if roll else request.POST.get('name', '').strip()
        email = request.POST.get('email', '').strip().lower()
        uploads = request.FILES.getlist('photos')
        if not name or len(name) > 100 or not uploads:
            return error('Enter your name and choose photos.')
        try:
            if email:
                validate_email(email)
            if not roll:
                roll = Roll(studio=item, name=name, email=email)
            if len(uploads) + (roll.photos.count() if roll.pk else 0) > info['limit']:
                return error('Photo limit reached.')
            images = []
            for upload in uploads:
                if upload.size > 12000000:
                    return error('Choose images under 12 MB.')
                with Image.open(upload, formats=['JPEG', 'PNG', 'WEBP']) as im:
                    if im.width * im.height > 25000000:
                        return error('Choose a smaller image.')
                    images.append(compressed_photo(im))
        except (Image.DecompressionBombError, ValidationError, OSError, ValueError):
            return error('Check your email and use JPEG, PNG or WebP photos.')
        # Serialize the final quota check across every guest in this event.
        item = Studio.objects.select_for_update().get(pk=pk)
        info = details(item)
        if info['ended'] or info['status'] != 'live':
            return error('Event closed.', 410)
        if Photo.objects.filter(roll__studio=item).count() + len(images) > EVENT_LIMIT:
            return error('Event limit reached. Remove photos or refresh to check capacity.', 409)
        if len(images) > info['limit']:
            return error('Photo limit reached.', 409)
        if roll.pk:
            roll = Roll.objects.select_for_update().get(pk=roll.pk)
            if roll.photos.count() + len(images) > info['limit']:
                return error('Photo limit reached.')
        roll.save()
        request.session[str(pk)] = str(roll.key)
        save_photos(roll, images)
    info['remaining'] = max(0, EVENT_LIMIT - Photo.objects.filter(roll__studio=item).count())
    return JsonResponse(dict(info, opted_in=bool(roll and roll.email), photos=list(roll.photos.values_list('pk', flat=True)) if roll else []))

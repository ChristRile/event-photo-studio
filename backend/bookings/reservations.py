from datetime import datetime, timedelta
from hashlib import sha256
from zoneinfo import ZoneInfo

from django import forms
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils.timezone import now
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from .models import Event, Studio

MANILA = ZoneInfo('Asia/Manila')
Status = Event.Status
HELD = [Status.RESERVED, Status.ACTIVE]
CONFLICT = 'Another reservation holds this time. Choose a different slot.'


def error(message, status=400):
    return JsonResponse({'error': message}, status=status)


def role(user):
    return 'admin' if user.is_staff else 'host'


def schedule(studio):
    return [datetime.combine(studio.date, t, MANILA) for t in (studio.start, studio.end)]


def overlaps(start, end, exclude=None):
    return Event.objects.exclude(pk=exclude).filter(status__in=HELD, starts_at__lt=end, ends_at__gt=start).exists()


def state(item):
    if item.status in HELD and item.ends_at <= now():
        return 'completed'
    if item.status == Status.PENDING and item.ends_at <= now():
        return 'expired'
    if item.status in HELD:
        return 'live' if item.starts_at <= now() else 'confirmed'
    return item.status


def edit_version(item, studio):
    values = [item.event_type, item.starts_at, item.ends_at, item.status, item.notes,
              item.client_name, item.client_email, item.guest_count]
    if studio:
        values.extend([studio.location, studio.limit, studio.closed])
    return sha256(repr(values).encode()).hexdigest()


def summary(item):
    return dict(id=item.pk, title=item.event_type, start=item.starts_at.isoformat(), end=item.ends_at.isoformat(),
                status=state(item), approved=item.status in HELD)


def outstanding(host):
    return Studio.objects.filter(host=host, reservation__status__in=[Status.PENDING, *HELD],
                                 reservation__ends_at__gt=now())


@transaction.atomic
def request_slot(request, form_class, instance=None):
    # Serialize submissions from the same account, including separate browser sessions.
    User.objects.select_for_update().get(pk=request.user.pk)
    if instance:
        instance = Studio.objects.select_for_update().get(pk=instance.pk)
    form = form_class(request.POST, instance=instance)
    if not form.is_valid():
        return error(next(iter(form.errors.values()))[0])
    studio = form.save(commit=False)
    start, end = schedule(studio)
    if start >= end:
        return error('End time must be after start time.')
    item = None
    if studio.reservation_id:
        item = Event.objects.select_for_update().get(pk=studio.reservation_id)
        if item.status != Status.PENDING:
            if (item.starts_at, item.ends_at, item.event_type) != (start, end, studio.title):
                return error('Only pending requests can change their name or schedule.', 409)
            if item.status not in HELD:
                return error('This request is locked.', 409)
    if not item or item.status == Status.PENDING:
        if item and item.ends_at <= now():
            return error('This request has expired. Start a new request.', 409)
        if outstanding(request.user).exclude(pk=studio.pk).exists():
            return error('You already have an upcoming event or pending request. Check My events.', 409)
        if start <= now():
            return error('Choose a future start time in Manila.')
        if overlaps(start, end):
            return error(CONFLICT, 409)
        user = request.user
        if not item:
            item = Event(client_name=user.get_full_name() or user.username,
                         client_email=user.email, status=Status.PENDING)
        item.starts_at, item.ends_at, item.event_type = start, end, studio.title
        item.save()
    studio.host = request.user
    studio.reservation = item
    studio.save()
    return JsonResponse({'id': studio.pk, 'status': state(item)})


@never_cache
@require_GET
def calendar(request):
    if not request.user.is_authenticated:
        return error('Log in first.', 401)
    try:
        start = datetime.strptime(request.GET.get('month', ''), '%Y-%m').replace(tzinfo=MANILA)
        end = (start + timedelta(days=32)).replace(day=1)
    except (ValueError, OverflowError):
        return error('Choose a valid month.')
    items = Event.objects.filter(status__in=HELD, starts_at__lt=end, ends_at__gt=start)
    return JsonResponse({'slots': list(items.order_by('starts_at').values('starts_at', 'ends_at'))})


def staff_error(user):
    if not user.is_authenticated:
        return error('Log in first.', 401)
    return error('Management access is limited to administrators.', 403)


@never_cache
@require_GET
def management(request):
    if not request.user.is_staff:
        return staff_error(request.user)
    items = Event.objects.select_related('studio').prefetch_related('decisions__actor')
    rows = []
    for item in items.order_by('-created_at'):
        studio = getattr(item, 'studio', None)
        rows.append(dict(summary(item), name=item.client_name, email=item.client_email,
                         location=studio.location if studio else '', notes=item.notes,
                         version=edit_version(item, studio),
                         limit=studio.limit if studio else None,
                         closed=studio.closed if studio else False,
                         date=item.starts_at.astimezone(MANILA).date(),
                         end_date=item.ends_at.astimezone(MANILA).date(),
                         start_time=item.starts_at.astimezone(MANILA).time().isoformat(),
                         end_time=item.ends_at.astimezone(MANILA).time().isoformat(),
                         guests=item.guest_count, source='Host' if studio else 'Inquiry',
                         history=[dict(action=d.action, note=d.note, amount=d.amount,
                                       date=d.created, actor=d.actor.username if d.actor else '')
                                  for d in item.decisions.all()]))
    return JsonResponse({'items': rows})


class ManagementEdit(forms.Form):
    title = forms.CharField(max_length=100)
    date = forms.DateField()
    start_time = forms.TimeField()
    end_time = forms.TimeField()
    notes = forms.CharField(required=False)
    guests = forms.IntegerField(required=False, min_value=0, max_value=2147483647)

    def __init__(self, data, *, studio):
        super().__init__(data)
        if studio:
            self.fields.update(location=forms.CharField(max_length=150),
                               limit=forms.IntegerField(min_value=1, max_value=5),
                               closed=forms.BooleanField(required=False))
        else:
            self.fields.update(name=forms.CharField(max_length=150), email=forms.EmailField(max_length=254),
                               end_date=forms.DateField())


@transaction.atomic
def edit_reservation(request, pk):
    # Match the host editor's lock order so a simultaneous edit cannot split the schedule.
    studio = Studio.objects.select_for_update().filter(reservation_id=pk).first()
    item = get_object_or_404(Event.objects.select_for_update(), pk=pk)
    status = state(item)
    if status not in ('pending', 'confirmed', 'live'):
        return error('This reservation is no longer editable.', 409)
    if request.POST.get('version') != edit_version(item, studio):
        return error('The reservation changed. Refresh before editing again.', 409)
    form = ManagementEdit(request.POST, studio=studio)
    if not form.is_valid():
        field, errors = next(iter(form.errors.items()))
        return error(f'{field.replace("_", " ").capitalize()}: {errors[0]}')
    data = form.cleaned_data
    start = datetime.combine(data['date'], data['start_time'], MANILA)
    end = datetime.combine(data.get('end_date', data['date']), data['end_time'], MANILA)
    if end <= start or end <= now():
        return error('End time must be in the future and after the start.')
    if status == 'live' and start != item.starts_at:
        return error('The start of a live event cannot change.', 409)
    if status != 'live' and start != item.starts_at and start <= now():
        return error('Choose a future start time in Manila.')
    if overlaps(start, end, exclude=item.pk):
        return error(CONFLICT, 409)

    changes = []
    def update(obj, **fields):
        for key, value in fields.items():
            if getattr(obj, key) != value:
                changes.append(key)
                setattr(obj, key, value)
        obj.save(update_fields=list(fields))

    previous = (item.starts_at, item.ends_at)
    contact = {} if studio else dict(client_name=data['name'], client_email=data['email'])
    update(item, event_type=data['title'], starts_at=start, ends_at=end,
           guest_count=data['guests'], notes=data['notes'], **contact)
    if studio:
        update(studio, title=data['title'], location=data['location'], date=data['date'],
               start=data['start_time'], end=data['end_time'], limit=data['limit'], closed=data['closed'])
    if changes:
        note = ', '.join(changes)
        if previous != (start, end):
            note = 'Previous Manila schedule ' + ' - '.join(
                t.astimezone(MANILA).strftime('%Y-%m-%d %H:%M') for t in previous) + '. ' + note
        item.decisions.create(actor=request.user, action='edit', note=note[:240])
    return JsonResponse(summary(item))


@require_POST
def decide(request, pk):
    if not request.user.is_staff:
        return staff_error(request.user)
    action = request.POST.get('action')
    if action == 'edit':
        try:
            return edit_reservation(request, pk)
        except IntegrityError as exc:
            if 'event_booking_overlap' in str(exc):
                return error(CONFLICT, 409)
            raise
    changes = {
        'approve': (Status.PENDING, Status.ACTIVE),
        'reject': (Status.PENDING, Status.REJECTED),
        'release': (HELD, Status.CANCELLED),
        'donate': (HELD, None),
    }
    if action not in changes:
        return error('Unknown action.')
    before, after = changes[action]
    note = request.POST.get('note', '').strip()
    if len(note) > 240 or (action in ('release', 'reject') and not note):
        return error('Enter a reason for rejection or release. Notes can contain up to 240 characters.')
    amount = None
    if action == 'donate':
        try:
            amount = forms.DecimalField(min_value=0, max_digits=10, decimal_places=2).clean(
                request.POST.get('amount'))
        except ValidationError:
            return error('Enter a valid amount in PHP.')
    try:
        with transaction.atomic():
            item = get_object_or_404(Event.objects.select_for_update(), pk=pk)
            if amount == 0:
                return error('Enter the amount received.')
            if item.status not in (before if isinstance(before, list) else [before]):
                return error('Reservation changed. Refresh and try again.', 409)
            if action == 'release' and item.starts_at <= now():
                return error('Only upcoming slots can be released.', 409)
            if action == 'approve' and item.ends_at <= now():
                return error('This event has already ended.', 409)
            if action == 'approve':
                if (request.POST.get('start') != item.starts_at.isoformat()
                        or request.POST.get('end') != item.ends_at.isoformat()):
                    return error('Schedule changed. Refresh and review again.', 409)
                if overlaps(item.starts_at, item.ends_at):
                    return error(CONFLICT, 409)
            if after:
                item.status = after
                item.save(update_fields=['status'])
            item.decisions.create(action=action, actor=request.user, amount=amount, note=note)
    except IntegrityError as exc:
        if 'event_booking_overlap' in str(exc):
            return error(CONFLICT, 409)
        raise
    return JsonResponse(summary(item))

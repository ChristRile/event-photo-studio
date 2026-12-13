import uuid

from django.db import models
from django.db.models import F, Q


class Event(models.Model):
    class Status(models.TextChoices):
        PENDING = 'pending', 'Pending approval'
        REJECTED = 'rejected', 'Rejected'
        RESERVED = 'reserved', 'Reserved'
        ACTIVE = 'active', 'Active'
        COMPLETED = 'completed', 'Completed'
        CANCELLED = 'cancelled', 'Cancelled'

    client_name = models.CharField(max_length=150)
    client_email = models.EmailField()
    event_type = models.CharField(max_length=100)
    guest_count = models.PositiveIntegerField(null=True, blank=True)
    notes = models.TextField(blank=True)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.RESERVED)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(starts_at__lt=F('ends_at')),
                name='event_starts_before_ends',
            ),
        ]
        indexes = [
            models.Index(fields=['status', 'starts_at', 'ends_at'], name='event_booking_window_idx'),
        ]




class Decision(models.Model):
    event = models.ForeignKey(Event, related_name='decisions', on_delete=models.CASCADE)
    actor = models.ForeignKey('auth.User', null=True, on_delete=models.SET_NULL)
    action = models.CharField(max_length=20)
    note = models.CharField(max_length=240, blank=True)
    amount = models.DecimalField(max_digits=10, decimal_places=2, null=True)
    created = models.DateTimeField(auto_now_add=True)


class Studio(models.Model):
    reservation = models.OneToOneField(Event, null=True, on_delete=models.PROTECT, related_name='studio')
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    host = models.ForeignKey('auth.User', on_delete=models.CASCADE)
    title = models.CharField(max_length=100)
    location = models.CharField(max_length=150)
    date = models.DateField()
    start = models.TimeField()
    end = models.TimeField()
    limit = models.PositiveSmallIntegerField(default=5)
    closed = models.BooleanField(default=False)
    pages = models.JSONField(default=list)


class Roll(models.Model):
    studio = models.ForeignKey(Studio, on_delete=models.CASCADE, related_name='rolls')
    key = models.UUIDField(default=uuid.uuid4, unique=True)
    name = models.CharField(max_length=100)
    email = models.EmailField(blank=True)


class Photo(models.Model):
    roll = models.ForeignKey(Roll, on_delete=models.CASCADE, related_name='photos')
    image = models.BinaryField(null=True)
    object_key = models.CharField(max_length=200, blank=True)

    def content(self):
        from .storage import read
        return read(self.object_key) if self.object_key else bytes(self.image)


class Publication(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    studio = models.ForeignKey(Studio, on_delete=models.CASCADE, related_name='publications')
    created = models.DateTimeField(auto_now_add=True)
    pdf = models.BinaryField(null=True)
    object_key = models.CharField(max_length=200, blank=True)

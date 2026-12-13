import { Field } from '../atoms/StudioUI';

export default function ManagementEventFields({ item }) {
  const host = item.source === 'Host';
  const live = item.status === 'live';
  return (
    <>
      <input type="hidden" name="version" value={item.version} />
      <Field label="Event name" name="title" maxLength={100} defaultValue={item.title} />
      {host ? (
        <Field label="Location" name="location" maxLength={150} defaultValue={item.location} />
      ) : (
        <>
          <Field label="Client name" name="name" defaultValue={item.name} maxLength={150} />
          <Field label="Client email" name="email" type="email" defaultValue={item.email} />
        </>
      )}
      <div className="edit-fields">
        <Field
          label={host ? 'Event date' : 'Start date'}
          type="date"
          name="date"
          readOnly={live}
          defaultValue={item.date}
        />
        <Field
          label="Start (Manila)"
          type="time"
          name="start_time"
          readOnly={live}
          defaultValue={item.start_time}
        />
        {!host && <Field label="End date" type="date" name="end_date" defaultValue={item.end_date} />}
        <Field label="End (Manila)" type="time" name="end_time" defaultValue={item.end_time} />
      </div>
      {live && <p>The event has started. Its start time is locked.</p>}
      <div className="edit-fields">
        <Field
          label="Expected guests (optional)"
          type="number"
          min="0"
          name="guests"
          required={false}
          defaultValue={item.guests ?? ''}
        />
        {host && (
          <Field
            label="Photos per guest"
            type="number"
            name="limit"
            min="1"
            max="5"
            defaultValue={item.limit}
          />
        )}
      </div>
      <label className="field">
        Event notes (optional)
        <textarea rows="3" name="notes" defaultValue={item.notes} />
      </label>
      {host && (
        <>
          <label>
            <input type="checkbox" name="closed" defaultChecked={item.closed} /> Close uploads
          </label>
          <p>
            Changing the end time also moves the photo and draft deletion deadline. The guest link stays
            the same.
          </p>
        </>
      )}
    </>
  );
}

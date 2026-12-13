-- Install on Supabase with the verified project origin substituted by Django.
-- Invoker rights only. The cron job runs as the installing database owner.
CREATE OR REPLACE FUNCTION afterglow.expire_media() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog
AS $cleanup$
DECLARE
  keys text[];
  bucket text;
  secret_value text;
  result extensions.http_response;
BEGIN
  IF NOT pg_try_advisory_xact_lock(21938241) THEN RETURN; END IF;

  -- Clear personal details and stale drafts even if the Storage API is down.
  UPDATE afterglow.bookings_studio s SET pages='[]'::jsonb
    FROM afterglow.bookings_event e
    WHERE e.id=s.reservation_id AND e.ends_at<=now() AND s.pages <> '[]'::jsonb;
  UPDATE afterglow.bookings_roll r SET name='', email=''
    FROM afterglow.bookings_studio s JOIN afterglow.bookings_event e ON e.id=s.reservation_id
    WHERE s.id=r.studio_id AND e.ends_at<=now() AND (r.name<>'' OR r.email<>'');

  FOREACH bucket IN ARRAY ARRAY['afterglow-photos', 'afterglow-albums'] LOOP
    BEGIN
      IF bucket='afterglow-photos' THEN
        SELECT array_agg(o.name) INTO keys
        FROM storage.objects o
        JOIN afterglow.bookings_studio s ON s.id::text=split_part(o.name,'/',1)
        JOIN afterglow.bookings_event e ON e.id=s.reservation_id
        WHERE o.bucket_id=bucket AND e.ends_at<=now()
          AND o.name ~ '^[0-9a-f-]{36}/[0-9a-f]{32}[.]jpg$';
      ELSE
        SELECT array_agg(o.name) INTO keys
        FROM storage.objects o
        LEFT JOIN afterglow.bookings_publication p ON p.object_key=o.name
        WHERE o.bucket_id=bucket AND coalesce(p.created,o.created_at)<=now()-interval '7 days'
          AND o.name ~ '^[0-9a-f-]{36}/[0-9a-f]{32}[.]pdf$';
      END IF;

      IF keys IS NOT NULL THEN
        SELECT decrypted_secret INTO STRICT secret_value FROM vault.decrypted_secrets
          WHERE name='afterglow_storage_cleanup';
        FOR i IN 0..((cardinality(keys)-1)/100) LOOP
          SELECT * INTO result FROM extensions.http((
            'DELETE', '__PROJECT_ORIGIN__/storage/v1/object/' || bucket,
            ARRAY[extensions.http_header('apikey',secret_value)],
            'application/json',json_build_object('prefixes',keys[i*100+1:i*100+100])::text
          )::extensions.http_request);
          IF result.status NOT BETWEEN 200 AND 299 THEN
            RAISE EXCEPTION 'Storage refused delete';
          END IF;
        END LOOP;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Storage cleanup failed for %, retrying next minute',bucket;
    END;
  END LOOP;

  -- Storage is authoritative for object deletion retries, including orphan uploads.
  DELETE FROM afterglow.bookings_photo p USING afterglow.bookings_roll r,
    afterglow.bookings_studio s, afterglow.bookings_event e
    WHERE p.roll_id=r.id AND r.studio_id=s.id AND s.reservation_id=e.id AND e.ends_at<=now();
  DELETE FROM afterglow.bookings_roll r USING afterglow.bookings_studio s, afterglow.bookings_event e
    WHERE r.studio_id=s.id AND s.reservation_id=e.id AND e.ends_at<=now();
  DELETE FROM afterglow.bookings_publication WHERE created<=now()-interval '7 days';
END;
$cleanup$;
REVOKE ALL ON FUNCTION afterglow.expire_media() FROM PUBLIC, anon, authenticated;

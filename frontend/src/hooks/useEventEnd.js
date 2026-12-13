import { useEffect, useState } from 'react';

// Cover long schedules without overflowing the browser timeout range.
export default function useEventEnd(event) {
  const end = event?.ends_at;
  const [expired, setExpired] = useState(null);
  useEffect(() => {
    if (!end) return;
    let timer;
    function check() {
      clearTimeout(timer);
      const delay = Date.parse(end) - Date.now();
      if (delay <= 0) setExpired(end);
      else timer = setTimeout(check, Math.min(delay, 86400000));
    }
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [end]);
  return event?.status === 'completed' || Boolean(end && expired === end);
}

export const root = '/api/studio/';
export const photo = (id) => root + 'photo/' + id;
export async function api(path, data) {
  const options = {};
  if (data) {
    const { csrf } = await api('session');
    const body = new FormData();
    Object.entries(data).forEach(([k, v]) => [v].flat().forEach((value) => body.append(k, value)));
    Object.assign(options, { method: 'POST', headers: { 'X-CSRFToken': csrf }, body });
  }
  const res = await fetch(root + path, options);
  if (res.status === 401) {
    window.location.assign('/login');
    throw Error('Log in to continue.');
  }
  const result = await res
    .json()
    .catch(() => ({
      error: res.status === 404 ? 'Event not found.' : 'Cannot reach the studio. Please try again.',
    }));
  if (!res.ok || result.error) throw Error(result.error || 'Please try again.');
  return result;
}

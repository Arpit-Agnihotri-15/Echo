export async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(path);
  if (!r.ok)
    throw new Error(
      (await r.json().catch(() => ({ message: r.statusText }))).message ??
        r.statusText
    );
  return (await r.json()) as T;
}

export async function postJson<T>(
  path: string,
  body: unknown = {}
): Promise<T> {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new Error((data as { message?: string }).message ?? r.statusText);
  return data as T;
}

export const ping = (name: string) => {
  void postJson('/api/event', { name }).catch(() => undefined);
};

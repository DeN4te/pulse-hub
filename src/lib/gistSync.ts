import { AppBackupPayload } from '../types';

const GIST_FILENAME = 'pulse-hub-backup.json';

export async function pushBackupToGist(
  token: string,
  gistId: string,
  payload: AppBackupPayload
): Promise<{ gistId: string; syncedAt: string }> {
  const cleanToken = token.trim();
  if (!cleanToken) throw new Error('Укажите GitHub Personal Access Token (с правом gist)');

  const body = {
    description: 'Pulse Hub — личный бэкап (Финансы, Тренировки, Вес)',
    public: false,
    files: {
      [GIST_FILENAME]: {
        content: JSON.stringify(payload, null, 2),
      },
    },
  };

  const url = gistId.trim()
    ? `https://api.github.com/gists/${gistId.trim()}`
    : 'https://api.github.com/gists';

  const res = await fetch(url, {
    method: gistId.trim() ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${cleanToken}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Ошибка GitHub (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  return {
    gistId: data.id,
    syncedAt: new Date().toISOString(),
  };
}

export async function pullBackupFromGist(
  token: string,
  gistId: string
): Promise<AppBackupPayload> {
  const cleanToken = token.trim();
  const cleanId = gistId.trim();
  if (!cleanId) throw new Error('Укажите Gist ID для загрузки');

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (cleanToken) {
    headers.Authorization = `Bearer ${cleanToken}`;
  }

  const res = await fetch(`https://api.github.com/gists/${cleanId}`, { headers });
  if (!res.ok) {
    throw new Error(`Не удалось загрузить Gist (${res.status})`);
  }
  const data = await res.json();
  const file = data.files?.[GIST_FILENAME] || Object.values(data.files || {})[0];
  if (!file || typeof (file as { content?: string }).content !== 'string') {
    throw new Error('В Gist не найден файл бэкапа');
  }
  const parsed = JSON.parse((file as { content: string }).content) as AppBackupPayload;
  if (!parsed || typeof parsed !== 'object' || !parsed.finance) {
    throw new Error('Некорректный формат бэкапа');
  }
  return parsed;
}

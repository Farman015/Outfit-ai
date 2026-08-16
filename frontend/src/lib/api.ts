import { getDeviceId } from './session';
import { Combo, OutfitResult, WardrobeItem } from './types';

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL;

/** Full URL for a stored wardrobe photo. */
export function imageUrl(storagePath: string): string {
  return `${BASE}/api/files/${storagePath}`;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    let detail = 'Something went wrong. Please try again.';
    try {
      const body = await res.json();
      if (body?.detail) detail = body.detail;
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}

export async function fetchWardrobe(): Promise<WardrobeItem[]> {
  const device_id = await getDeviceId();
  return request<WardrobeItem[]>(`/wardrobe?device_id=${encodeURIComponent(device_id)}`);
}

export async function uploadItem(imageBase64: string, mimeType: string): Promise<WardrobeItem> {
  const device_id = await getDeviceId();
  return request<WardrobeItem>('/wardrobe', {
    method: 'POST',
    body: JSON.stringify({ device_id, image_base64: imageBase64, mime_type: mimeType }),
  });
}

export async function updateItem(
  id: string,
  updates: Partial<Pick<WardrobeItem, 'title' | 'category' | 'color' | 'pattern' | 'fabric' | 'description'>>,
): Promise<WardrobeItem> {
  return request<WardrobeItem>(`/wardrobe/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
}

export async function deleteItem(id: string): Promise<void> {
  await request(`/wardrobe/${id}`, { method: 'DELETE' });
}

export async function resetWardrobe(): Promise<void> {
  const device_id = await getDeviceId();
  await request(`/wardrobe/reset?device_id=${encodeURIComponent(device_id)}`, { method: 'POST' });
}

export async function generateOutfit(
  mode: 'quick' | 'plan',
  occasion?: string,
  weather?: string,
): Promise<OutfitResult> {
  const device_id = await getDeviceId();
  return request<OutfitResult>('/outfit/generate', {
    method: 'POST',
    body: JSON.stringify({ device_id, mode, occasion, weather }),
  });
}

export async function saveCombo(
  outfit: OutfitResult,
): Promise<Combo> {
  const device_id = await getDeviceId();
  return request<Combo>('/combos', {
    method: 'POST',
    body: JSON.stringify({
      device_id,
      item_ids: outfit.items.map((i) => i.id),
      reason: outfit.reason,
      occasion: outfit.occasion,
      mode: outfit.mode,
    }),
  });
}

export async function fetchCombos(): Promise<Combo[]> {
  const device_id = await getDeviceId();
  return request<Combo[]>(`/combos?device_id=${encodeURIComponent(device_id)}`);
}

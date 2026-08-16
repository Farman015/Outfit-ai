import { storage } from '@/src/utils/storage';

const DEVICE_KEY = 'outfit-ai-device-id';

function makeId(): string {
  return 'dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

let cached: string | null = null;

/** Stable per-install device id used to scope wardrobe + combos on the backend. */
export async function getDeviceId(): Promise<string> {
  if (cached) return cached;
  const existing = await storage.getItem<string>(DEVICE_KEY, '');
  if (existing) {
    cached = existing;
    return existing;
  }
  const fresh = makeId();
  await storage.setItem(DEVICE_KEY, fresh);
  cached = fresh;
  return fresh;
}

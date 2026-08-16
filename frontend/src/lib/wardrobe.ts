import { decode } from 'base64-arraybuffer';
import { ensureAnonymousSession, supabase } from './supabase';

export type WardrobeItem = {
  id: string;
  photo_path: string;
  title?: string | null;
  category?: string | null;
  color?: string | null;
  pattern?: string | null;
  fabric?: string | null;
  description?: string | null;
  created_at?: string;
  imageUrl?: string;
};

export async function loadWardrobe(): Promise<WardrobeItem[]> {
  if (!supabase) throw new Error('Supabase is not configured yet.');
  const { data, error } = await supabase.from('wardrobe_items').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return Promise.all((data ?? []).map(async (item) => {
    const signed = await supabase.storage.from('wardrobe').createSignedUrl(item.photo_path, 3600);
    return { ...item, imageUrl: signed.data?.signedUrl };
  }));
}

export async function saveWardrobePhoto(base64: string, mimeType = 'image/jpeg') {
  if (!supabase) throw new Error('Supabase is not configured yet.');
  const session = await ensureAnonymousSession();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const path = `${session.user.id}/${id}.jpg`;
  const upload = await supabase.storage.from('wardrobe').upload(path, decode(base64), { contentType: mimeType, upsert: false });
  if (upload.error) throw upload.error;
  const inserted = await supabase.from('wardrobe_items').insert({ id, user_id: session.user.id, photo_path: path, ai_status: 'pending' }).select().single();
  if (inserted.error) {
    await supabase.storage.from('wardrobe').remove([path]);
    throw inserted.error;
  }
  return { ...inserted.data, base64 } as WardrobeItem;
}

export async function updateWardrobe(id: string, patch: Partial<WardrobeItem>) {
  if (!supabase) throw new Error('Supabase is not configured yet.');
  const { data, error } = await supabase.from('wardrobe_items').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select().single();
  if (error) throw error;
  return data as WardrobeItem;
}

export async function clearWardrobe() {
  if (!supabase) throw new Error('Supabase is not configured yet.');
  const session = await ensureAnonymousSession();
  const rows = await supabase.from('wardrobe_items').select('id,photo_path').eq('user_id', session.user.id);
  if (rows.error) throw rows.error;
  if (rows.data?.length) await supabase.storage.from('wardrobe').remove(rows.data.map((row) => row.photo_path));
  const deleted = await supabase.from('wardrobe_items').delete().eq('user_id', session.user.id);
  if (deleted.error) throw deleted.error;
}
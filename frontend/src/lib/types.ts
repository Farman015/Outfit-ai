export type Category = 'top' | 'bottom' | 'shoes' | 'outerwear' | 'accessory';

export interface WardrobeItem {
  id: string;
  device_id: string;
  title: string;
  category: Category | string;
  color: string;
  pattern: string;
  fabric: string;
  description: string;
  storage_path: string;
  created_at: string;
}

export interface OutfitResult {
  items: WardrobeItem[];
  reason: string;
  occasion?: string | null;
  mode: string;
}

export interface Combo {
  id: string;
  device_id: string;
  item_ids: string[];
  items: WardrobeItem[];
  reason: string;
  occasion?: string | null;
  mode: string;
  name: string;
  day?: string | null;
  created_at: string;
}

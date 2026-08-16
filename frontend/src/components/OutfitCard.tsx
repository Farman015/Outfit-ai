import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { imageUrl } from '@/src/lib/api';
import { OutfitResult } from '@/src/lib/types';

const COLORS = {
  ink: '#2C2825', muted: '#7A736D', border: '#EBE4DA', card: '#FFFFFF',
  primary: '#8C6D53', accent: '#D4A373', tint: '#F3EADD', green: '#606C38',
};

interface Props {
  outfit: OutfitResult;
  loading?: boolean;
  saved?: boolean;
  onRegenerate: () => void;
  onSave: () => void;
}

/** Shared editorial outfit card — used by both Quick combo and Plan a day. */
export default function OutfitCard({ outfit, loading, saved, onRegenerate, onSave }: Props) {
  const label = outfit.occasion ? outfit.occasion : outfit.mode === 'plan' ? 'Planned look' : 'Quick combo';
  return (
    <View testID="outfit-card" style={styles.card}>
      <View style={styles.head}>
        <View style={styles.tag}><Ionicons name="sparkles" size={13} color={COLORS.primary} /><Text style={styles.tagText}>{label.toUpperCase()}</Text></View>
        <Text style={styles.pieceCount}>{outfit.items.length} pieces</Text>
      </View>

      <View style={styles.grid}>
        {outfit.items.map((item, index) => (
          <View
            key={item.id}
            testID={`outfit-item-${item.category}`}
            style={[styles.tile, index === 0 && outfit.items.length > 1 ? styles.tileHero : styles.tileSmall]}
          >
            <Image source={{ uri: imageUrl(item.storage_path) }} style={styles.tileImage} contentFit="cover" transition={200} />
            <View style={styles.tileLabel}>
              <Text style={styles.tileCat}>{item.category}</Text>
              <Text style={styles.tileTitle} numberOfLines={1}>{item.title}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.reasonRow}>
        <View style={styles.reasonIcon}><Ionicons name="chatbubble-ellipses-outline" size={15} color={COLORS.primary} /></View>
        <Text testID="outfit-reason" style={styles.reason}>{outfit.reason}</Text>
      </View>

      <View style={styles.actions}>
        <Pressable testID="regenerate-outfit-button" onPress={onRegenerate} disabled={loading} style={({ pressed }) => [styles.regen, pressed && styles.pressed]}>
          {loading ? <ActivityIndicator size="small" color={COLORS.primary} /> : <Ionicons name="refresh" size={18} color={COLORS.primary} />}
          <Text style={styles.regenText}>Regenerate</Text>
        </Pressable>
        <Pressable testID="save-combo-button" onPress={onSave} disabled={saved} style={({ pressed }) => [styles.save, saved && styles.saveDone, pressed && styles.pressed]}>
          <Ionicons name={saved ? 'checkmark' : 'bookmark-outline'} size={18} color="#fff" />
          <Text style={styles.saveText}>{saved ? 'Saved' : 'Save combo'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.card, borderRadius: 24, padding: 16, borderWidth: 1, borderColor: COLORS.border, shadowColor: COLORS.primary, shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.tint, paddingHorizontal: 11, height: 28, borderRadius: 14 },
  tagText: { color: COLORS.primary, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  pieceCount: { color: COLORS.muted, fontSize: 12, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { borderRadius: 16, overflow: 'hidden', backgroundColor: COLORS.tint },
  tileHero: { width: '100%', aspectRatio: 1.5 },
  tileSmall: { width: '47.5%', aspectRatio: 0.95 },
  tileImage: { width: '100%', height: '100%' },
  tileLabel: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 10, backgroundColor: 'rgba(44,40,37,0.42)' },
  tileCat: { color: '#F3EADD', fontSize: 9, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  tileTitle: { color: '#fff', fontSize: 13, fontWeight: '700', marginTop: 2 },
  reasonRow: { flexDirection: 'row', gap: 10, marginTop: 16, alignItems: 'flex-start' },
  reasonIcon: { width: 28, height: 28, borderRadius: 14, backgroundColor: COLORS.tint, alignItems: 'center', justifyContent: 'center' },
  reason: { flex: 1, color: COLORS.ink, fontSize: 14, lineHeight: 21, fontStyle: 'italic' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  regen: { flex: 1, height: 50, borderRadius: 25, borderWidth: 1.5, borderColor: COLORS.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  regenText: { color: COLORS.primary, fontWeight: '700', fontSize: 14 },
  save: { flex: 1, height: 50, borderRadius: 25, backgroundColor: COLORS.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  saveDone: { backgroundColor: COLORS.green },
  saveText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  pressed: { opacity: 0.85 },
});

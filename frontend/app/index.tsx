import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, FlatList, Linking, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import OutfitCard from '@/src/components/OutfitCard';
import {
  deleteItem, fetchWardrobe, generateOutfit, imageUrl, resetWardrobe, saveCombo, updateItem, uploadItem,
} from '@/src/lib/api';
import { OutfitResult, WardrobeItem } from '@/src/lib/types';
import { storage } from '@/src/utils/storage';

const COLORS = {
  bg: '#FDFBF7', ink: '#2C2825', muted: '#7A736D', border: '#EBE4DA', card: '#FFFFFF',
  primary: '#8C6D53', accent: '#D4A373', tint: '#F3EADD', green: '#606C38', error: '#BC6C25',
};
const STYLE_NOTES = ['Casual', 'Minimalist', 'Streetwear', 'Formal', 'Classic', 'Colorful', 'Vintage', 'Sporty'];
const CATEGORIES = ['top', 'bottom', 'shoes', 'outerwear', 'accessory'];
const OCCASIONS = ['Uni', 'Work', 'Date', 'Gym', 'Formal event', 'Casual hangout'];

type Tab = 'wardrobe' | 'outfit' | 'profile';
type Tone = 'info' | 'success' | 'warn';

export default function Index() {
  const insets = useSafeAreaInsets();
  const [ready, setReady] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const [name, setName] = useState('');
  const [preferences, setPreferences] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>('wardrobe');
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [modal, setModal] = useState<'add' | 'edit' | 'reset' | 'settings' | null>(null);
  const [editing, setEditing] = useState<WardrobeItem | null>(null);
  const [editValues, setEditValues] = useState({ title: '', category: '', color: '' });
  const [toast, setToast] = useState<{ msg: string; tone: Tone } | null>(null);
  const toastAnim = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, tone: Tone = 'info') => {
    setToast({ msg, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    Animated.spring(toastAnim, { toValue: 1, useNativeDriver: true, friction: 9 }).start();
    toastTimer.current = setTimeout(() => {
      Animated.timing(toastAnim, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => setToast(null));
    }, 2600);
  }, [toastAnim]);

  useEffect(() => {
    (async () => {
      const done = await storage.getItem<boolean>('outfit-ai-onboarded', false);
      const savedName = await storage.getItem<string>('outfit-ai-name', '');
      const prefs = await storage.getItem<string[]>('outfit-ai-preferences', []);
      setOnboarded(!!done);
      setName(savedName || '');
      setPreferences(prefs || []);
      setReady(true);
    })();
  }, []);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await fetchWardrobe());
    } catch {
      showToast('Could not load your wardrobe', 'warn');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (ready && onboarded) loadItems();
  }, [ready, onboarded, loadItems]);

  const completeOnboarding = async () => {
    await storage.setItem('outfit-ai-onboarded', true);
    await storage.setItem('outfit-ai-name', name);
    await storage.setItem('outfit-ai-preferences', preferences);
    setOnboarded(true);
  };

  const togglePref = (note: string) =>
    setPreferences((cur) => (cur.includes(note) ? cur.filter((x) => x !== note) : [...cur, note]));

  const savePrefs = async (next: string[]) => {
    setPreferences(next);
    await storage.setItem('outfit-ai-preferences', next);
  };

  const ensurePermission = async (source: 'camera' | 'library') => {
    const current = source === 'camera'
      ? await ImagePicker.getCameraPermissionsAsync()
      : await ImagePicker.getMediaLibraryPermissionsAsync();
    if (current.granted) return true;
    const req = source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (req.granted) return true;
    if (!req.canAskAgain) setModal('settings');
    else showToast(`${source === 'camera' ? 'Camera' : 'Photo'} access is needed to add a piece`, 'warn');
    return false;
  };

  const choosePhoto = async (source: 'camera' | 'library') => {
    setModal(null);
    const ok = await ensurePermission(source);
    if (!ok) return;
    const result = source === 'camera'
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7, base64: true })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    if (result.canceled || !result.assets[0]?.base64) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const item = await uploadItem(asset.base64!, asset.mimeType ?? 'image/jpeg');
      setItems((cur) => [item, ...cur]);
      showToast(`Added your ${item.category}`, 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not add item', 'warn');
    } finally {
      setUploading(false);
    }
  };

  const openEditor = (item: WardrobeItem) => {
    setEditing(item);
    setEditValues({ title: item.title ?? '', category: item.category ?? '', color: item.color ?? '' });
    setModal('edit');
  };

  const saveEdit = async () => {
    if (!editing) return;
    try {
      const updated = await updateItem(editing.id, editValues);
      setItems((all) => all.map((i) => (i.id === editing.id ? { ...i, ...updated } : i)));
      setModal(null);
      showToast('Piece updated', 'success');
    } catch {
      showToast('Could not save changes', 'warn');
    }
  };

  const removeItem = async (id: string) => {
    setModal(null);
    try {
      await deleteItem(id);
      setItems((all) => all.filter((i) => i.id !== id));
      showToast('Piece removed', 'success');
    } catch {
      showToast('Could not remove piece', 'warn');
    }
  };

  const doReset = async () => {
    setModal(null);
    try {
      await resetWardrobe();
      setItems([]);
      showToast('Wardrobe cleared', 'success');
    } catch {
      showToast('Could not clear wardrobe', 'warn');
    }
  };

  const counts = useMemo(
    () => CATEGORIES.map((category) => ({ category, count: items.filter((i) => i.category === category).length })),
    [items],
  );

  if (!ready) {
    return <View style={styles.splash}><Text style={styles.splashBrand}>outfit ai</Text></View>;
  }
  if (!onboarded) {
    return (
      <Onboarding
        name={name} setName={setName}
        preferences={preferences} togglePref={togglePref}
        complete={completeOnboarding}
      />
    );
  }

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View>
          <Text style={styles.eyebrow}>{tab === 'outfit' ? 'STYLE STUDIO' : tab === 'profile' ? 'YOUR SPACE' : 'YOUR EDIT'}</Text>
          <Text style={styles.title}>{tab === 'outfit' ? 'Get an outfit' : tab === 'profile' ? 'Profile' : 'My wardrobe'}</Text>
        </View>
        <View style={styles.avatar}><Text style={styles.avatarText}>{(name || 'Y').slice(0, 1).toUpperCase()}</Text></View>
      </View>

      {tab === 'wardrobe' && (
        <WardrobeScreen
          items={items} loading={loading} uploading={uploading} insets={insets}
          onAdd={() => setModal('add')} onOpen={openEditor} onRefresh={loadItems}
        />
      )}
      {tab === 'outfit' && (
        <OutfitScreen
          items={items} insets={insets}
          showToast={showToast} goWardrobe={() => setTab('wardrobe')}
        />
      )}
      {tab === 'profile' && (
        <ProfileScreen
          name={name} items={items} counts={counts} preferences={preferences}
          togglePref={(n: string) => savePrefs(preferences.includes(n) ? preferences.filter((x) => x !== n) : [...preferences, n])}
          onReset={() => setModal('reset')} insets={insets}
        />
      )}

      <View style={[styles.nav, { paddingBottom: insets.bottom || 10 }]}>
        <NavButton icon="shirt-outline" active={tab === 'wardrobe'} label="Wardrobe" onPress={() => setTab('wardrobe')} />
        <NavButton icon="sparkles-outline" active={tab === 'outfit'} label="Get an outfit" onPress={() => setTab('outfit')} />
        <NavButton icon="person-outline" active={tab === 'profile'} label="Profile" onPress={() => setTab('profile')} />
      </View>

      {/* Add sheet */}
      <Modal visible={modal === 'add'} transparent animationType="slide" onRequestClose={() => setModal(null)}>
        <Pressable style={styles.shade} onPress={() => setModal(null)}>
          <Pressable style={[styles.sheet, { paddingBottom: (insets.bottom || 16) + 16 }]} onPress={() => {}}>
            <View style={styles.grab} />
            <Text style={styles.sheetTitle}>Add a new piece</Text>
            <Text style={styles.sheetSub}>A clean, well-lit photo works best. Keep the whole piece in frame and we&apos;ll catalog it for you.</Text>
            <Pressable testID="camera-option" onPress={() => choosePhoto('camera')} style={styles.option}>
              <View style={styles.optionIcon}><Ionicons name="camera-outline" size={22} color={COLORS.primary} /></View>
              <Text style={styles.optionText}>Take a photo</Text><Ionicons name="chevron-forward" size={18} color={COLORS.muted} />
            </Pressable>
            <Pressable testID="library-option" onPress={() => choosePhoto('library')} style={styles.option}>
              <View style={styles.optionIcon}><Ionicons name="images-outline" size={22} color={COLORS.primary} /></View>
              <Text style={styles.optionText}>Choose from library</Text><Ionicons name="chevron-forward" size={18} color={COLORS.muted} />
            </Pressable>
            <Pressable testID="add-cancel" onPress={() => setModal(null)} style={styles.textBtn}><Text style={styles.textBtnLabel}>Not now</Text></Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Edit sheet */}
      <Modal visible={modal === 'edit'} transparent animationType="slide" onRequestClose={() => setModal(null)}>
        <View style={styles.shade}>
          <View style={[styles.sheet, { paddingBottom: (insets.bottom || 16) + 8 }]}>
            <View style={styles.grab} />
            <KeyboardAwareScrollView bottomOffset={24} showsVerticalScrollIndicator={false} contentContainerStyle={styles.editScroll} keyboardShouldPersistTaps="handled">
              {editing && (
                <Image source={{ uri: imageUrl(editing.storage_path) }} style={styles.editPreview} contentFit="cover" />
              )}
              <Text style={styles.sheetTitle}>Edit piece</Text>
              <Text style={styles.inputLabel}>Name</Text>
              <TextInput testID="edit-title-input" value={editValues.title} onChangeText={(t) => setEditValues({ ...editValues, title: t })} placeholder="e.g. Linen shirt" placeholderTextColor="#B1AAA3" style={styles.input} />
              <Text style={styles.inputLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {CATEGORIES.map((c) => (
                  <Pressable key={c} testID={`category-chip-${c}`} onPress={() => setEditValues({ ...editValues, category: c })} style={[styles.chip, editValues.category === c && styles.chipActive]}>
                    <Text style={[styles.chipText, editValues.category === c && styles.chipTextActive]}>{c}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Text style={styles.inputLabel}>Color</Text>
              <TextInput testID="edit-color-input" value={editValues.color} onChangeText={(t) => setEditValues({ ...editValues, color: t })} placeholder="e.g. oat, navy, cherry" placeholderTextColor="#B1AAA3" style={styles.input} />
              <Pressable testID="save-edit-button" onPress={saveEdit} style={styles.primaryBtn}><Text style={styles.primaryBtnText}>Save changes</Text></Pressable>
              <Pressable testID="delete-item-button" onPress={() => editing && removeItem(editing.id)} style={styles.dangerBtn}>
                <Ionicons name="trash-outline" size={17} color={COLORS.error} /><Text style={styles.dangerText}>Remove piece</Text>
              </Pressable>
              <Pressable onPress={() => setModal(null)} style={styles.textBtn}><Text style={styles.textBtnLabel}>Cancel</Text></Pressable>
            </KeyboardAwareScrollView>
          </View>
        </View>
      </Modal>

      {/* Reset confirm */}
      <Modal visible={modal === 'reset'} transparent animationType="fade" onRequestClose={() => setModal(null)}>
        <Pressable style={styles.centerShade} onPress={() => setModal(null)}>
          <Pressable style={styles.dialog} onPress={() => {}}>
            <View style={styles.dialogIcon}><Ionicons name="trash-outline" size={24} color={COLORS.error} /></View>
            <Text style={styles.dialogTitle}>Clear your wardrobe?</Text>
            <Text style={styles.dialogSub}>This permanently removes every piece, photo and saved combo. This can&apos;t be undone.</Text>
            <Pressable testID="confirm-reset-button" onPress={doReset} style={[styles.primaryBtn, { backgroundColor: COLORS.error }]}><Text style={styles.primaryBtnText}>Yes, clear everything</Text></Pressable>
            <Pressable onPress={() => setModal(null)} style={styles.textBtn}><Text style={styles.textBtnLabel}>Keep my wardrobe</Text></Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Settings redirect */}
      <Modal visible={modal === 'settings'} transparent animationType="fade" onRequestClose={() => setModal(null)}>
        <Pressable style={styles.centerShade} onPress={() => setModal(null)}>
          <Pressable style={styles.dialog} onPress={() => {}}>
            <View style={styles.dialogIcon}><Ionicons name="lock-closed-outline" size={22} color={COLORS.primary} /></View>
            <Text style={styles.dialogTitle}>Permission blocked</Text>
            <Text style={styles.dialogSub}>Camera and photo access are turned off. Enable them in Settings to add pieces to your wardrobe.</Text>
            <Pressable testID="open-settings-button" onPress={() => { setModal(null); Linking.openSettings(); }} style={styles.primaryBtn}><Text style={styles.primaryBtnText}>Open Settings</Text></Pressable>
            <Pressable onPress={() => setModal(null)} style={styles.textBtn}><Text style={styles.textBtnLabel}>Not now</Text></Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {toast && (
        <Animated.View
          pointerEvents="none"
          testID="app-toast"
          style={[
            styles.toast,
            { top: insets.top + 8, opacity: toastAnim, transform: [{ translateY: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }] },
            toast.tone === 'success' && styles.toastSuccess,
            toast.tone === 'warn' && styles.toastWarn,
          ]}
        >
          <Ionicons
            name={toast.tone === 'success' ? 'checkmark-circle' : toast.tone === 'warn' ? 'alert-circle' : 'information-circle'}
            size={18} color="#fff"
          />
          <Text style={styles.toastText}>{toast.msg}</Text>
        </Animated.View>
      )}
    </View>
  );
}

/* ---------------- Onboarding ---------------- */
function Onboarding({ name, setName, preferences, togglePref, complete }: any) {
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);

  const requestPerms = async () => {
    await ImagePicker.requestCameraPermissionsAsync();
    await ImagePicker.requestMediaLibraryPermissionsAsync();
    complete();
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={styles.onboardScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.mark}><Ionicons name={page === 0 ? 'sparkles' : page === 1 ? 'shirt-outline' : 'camera-outline'} size={24} color="#fff" /></View>
        <Text style={styles.onboardKicker}>OUTFIT AI · YOUR DAILY EDIT</Text>

        {page === 0 && (
          <>
            <Text style={styles.hero}>Dress like{'\n'}yourself, daily.</Text>
            <Text style={styles.heroSub}>Catalog what you own. Get considered outfits made only from your real wardrobe — never things you don&apos;t have.</Text>
            <View style={styles.heroArt}>
              <LinearGradient colors={[COLORS.accent, COLORS.primary]} style={styles.artCircle}>
                <Ionicons name="shirt-outline" size={80} color={COLORS.bg} />
              </LinearGradient>
              <View style={styles.artDot} />
            </View>
          </>
        )}

        {page === 1 && (
          <>
            <Text style={styles.hero}>Let&apos;s get to{'\n'}know your style.</Text>
            <TextInput testID="onboarding-name-input" value={name} onChangeText={setName} placeholder="What should we call you?" placeholderTextColor="#B1AAA3" style={styles.nameInput} />
            <Text style={styles.inputLabel}>Pick a few style notes</Text>
            <View style={styles.chipWrap}>
              {STYLE_NOTES.map((note) => (
                <Pressable key={note} testID={`style-chip-${note}`} onPress={() => togglePref(note)} style={[styles.chip, preferences.includes(note) && styles.chipActive]}>
                  <Text style={[styles.chipText, preferences.includes(note) && styles.chipTextActive]}>{note}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {page === 2 && (
          <>
            <Text style={styles.hero}>One quick{'\n'}permission.</Text>
            <Text style={styles.heroSub}>To catalog your clothes, Outfit AI needs your camera and photo library. Your photos stay tied to your wardrobe only.</Text>
            <View style={styles.permList}>
              <View style={styles.permRow}><View style={styles.permIcon}><Ionicons name="camera-outline" size={20} color={COLORS.primary} /></View><View style={styles.permCopy}><Text style={styles.permTitle}>Camera</Text><Text style={styles.permSub}>Snap a piece to add it instantly.</Text></View></View>
              <View style={styles.permRow}><View style={styles.permIcon}><Ionicons name="images-outline" size={20} color={COLORS.primary} /></View><View style={styles.permCopy}><Text style={styles.permTitle}>Photo library</Text><Text style={styles.permSub}>Add clothes from existing photos.</Text></View></View>
            </View>
          </>
        )}
      </KeyboardAwareScrollView>

      <View style={[styles.onboardFooter, { paddingBottom: (insets.bottom || 16) + 12 }]}>
        <View style={styles.dots}>{[0, 1, 2].map((d) => <View key={d} style={[styles.dot, page === d && styles.dotActive]} />)}</View>
        {page < 2 ? (
          <Pressable testID="onboarding-next" onPress={() => setPage(page + 1)} disabled={page === 1 && !name.trim()} style={[styles.primaryBtn, page === 1 && !name.trim() && styles.btnDisabled]}>
            <Text style={styles.primaryBtnText}>{page === 0 ? 'Begin your edit' : 'Continue'}</Text>
            <Ionicons name="arrow-forward" size={18} color="#fff" />
          </Pressable>
        ) : (
          <>
            <Pressable testID="onboarding-enable-perms" onPress={requestPerms} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>Enable & open wardrobe</Text><Ionicons name="arrow-forward" size={18} color="#fff" />
            </Pressable>
            <Pressable testID="onboarding-skip-perms" onPress={complete} style={styles.textBtn}><Text style={styles.textBtnLabel}>Maybe later</Text></Pressable>
          </>
        )}
      </View>
    </View>
  );
}

/* ---------------- Wardrobe ---------------- */
function WardrobeScreen({ items, loading, uploading, insets, onAdd, onOpen, onRefresh }: any) {
  return (
    <View style={styles.flex}>
      {loading ? (
        <View style={styles.loading}><ActivityIndicator color={COLORS.primary} /><Text style={styles.loadingText}>Opening your wardrobe…</Text></View>
      ) : (
        <FlatList
          data={items}
          numColumns={2}
          keyExtractor={(i: WardrobeItem) => i.id}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={[styles.grid, { paddingBottom: insets.bottom + 130 }]}
          onRefresh={onRefresh}
          refreshing={false}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={styles.sectionRow}>
              <View>
                <Text style={styles.sectionTitle}>The lookbook</Text>
                <Text style={styles.sectionSub}>{items.length} {items.length === 1 ? 'piece' : 'pieces'} in rotation</Text>
              </View>
            </View>
          }
          ListEmptyComponent={<EmptyWardrobe onAdd={onAdd} />}
          renderItem={({ item }: { item: WardrobeItem }) => (
            <Pressable testID="wardrobe-item-card" onPress={() => onOpen(item)} style={({ pressed }) => [styles.itemCard, pressed && styles.pressedCard]}>
              <Image source={{ uri: imageUrl(item.storage_path) }} style={styles.itemImage} contentFit="cover" transition={200} />
              <View style={styles.itemInfo}>
                <Text style={styles.itemTitle} numberOfLines={1}>{item.title || 'Untitled piece'}</Text>
                <Text style={styles.itemMeta} numberOfLines={1}>{item.color || 'color pending'} · {item.category || 'unsorted'}</Text>
              </View>
            </Pressable>
          )}
        />
      )}

      <Pressable testID="add-item-button" onPress={onAdd} disabled={uploading} style={({ pressed }) => [styles.fab, { bottom: insets.bottom + 92 }, pressed && styles.fabPressed]}>
        {uploading ? <ActivityIndicator color="#fff" /> : <Ionicons name="add" size={28} color="#fff" />}
      </Pressable>
      {uploading && (
        <View style={[styles.uploadPill, { bottom: insets.bottom + 92 }]}>
          <Text style={styles.uploadPillText}>Cataloging your piece…</Text>
        </View>
      )}
    </View>
  );
}

function EmptyWardrobe({ onAdd }: any) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Ionicons name="sparkles-outline" size={30} color={COLORS.primary} /></View>
      <Text style={styles.emptyTitle}>A blank canvas</Text>
      <Text style={styles.emptySub}>Add your first piece and let&apos;s start building a wardrobe that feels like you.</Text>
      <Pressable testID="empty-add-item-button" onPress={onAdd} style={styles.outlineBtn}>
        <Ionicons name="add" size={18} color={COLORS.primary} /><Text style={styles.outlineText}>Add first piece</Text>
      </Pressable>
    </View>
  );
}

/* ---------------- Get an outfit ---------------- */
function OutfitScreen({ items, insets, showToast, goWardrobe }: any) {
  const [mode, setMode] = useState<'quick' | 'plan'>('quick');
  const [occasion, setOccasion] = useState<string | null>(null);
  const [weather, setWeather] = useState('');
  const [outfit, setOutfit] = useState<OutfitResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const enoughItems = items.length >= 2;

  const run = async (m: 'quick' | 'plan') => {
    if (!enoughItems) return;
    setBusy(true);
    setSaved(false);
    try {
      const result = await generateOutfit(m, m === 'plan' ? occasion ?? undefined : undefined, m === 'plan' ? weather.trim() || undefined : undefined);
      setOutfit(result);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not generate a look', 'warn');
    } finally {
      setBusy(false);
    }
  };

  const onSave = async () => {
    if (!outfit) return;
    try {
      await saveCombo(outfit);
      setSaved(true);
      showToast('Look saved to your combos', 'success');
    } catch {
      showToast('Could not save this look', 'warn');
    }
  };

  const switchMode = (m: 'quick' | 'plan') => { setMode(m); setOutfit(null); setSaved(false); };

  if (!enoughItems) {
    return (
      <ScrollView contentContainerStyle={[styles.outfitScroll, { paddingBottom: insets.bottom + 130 }]} showsVerticalScrollIndicator={false}>
        <View style={styles.needMore}>
          <View style={styles.emptyIcon}><Ionicons name="shirt-outline" size={28} color={COLORS.primary} /></View>
          <Text style={styles.emptyTitle}>Add a few pieces first</Text>
          <Text style={styles.emptySub}>Outfit AI builds looks only from clothes you own. Add at least 2 pieces and the studio unlocks.</Text>
          <Pressable testID="go-wardrobe-button" onPress={goWardrobe} style={styles.outlineBtn}>
            <Ionicons name="add" size={18} color={COLORS.primary} /><Text style={styles.outlineText}>Go to wardrobe</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  return (
    <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={[styles.outfitScroll, { paddingBottom: insets.bottom + 130 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={styles.segment}>
        <Pressable testID="mode-quick" onPress={() => switchMode('quick')} style={[styles.segmentBtn, mode === 'quick' && styles.segmentActive]}>
          <Ionicons name="flash-outline" size={16} color={mode === 'quick' ? '#fff' : COLORS.muted} />
          <Text style={[styles.segmentText, mode === 'quick' && styles.segmentTextActive]}>Quick combo</Text>
        </Pressable>
        <Pressable testID="mode-plan" onPress={() => switchMode('plan')} style={[styles.segmentBtn, mode === 'plan' && styles.segmentActive]}>
          <Ionicons name="calendar-outline" size={16} color={mode === 'plan' ? '#fff' : COLORS.muted} />
          <Text style={[styles.segmentText, mode === 'plan' && styles.segmentTextActive]}>Plan a day</Text>
        </Pressable>
      </View>

      {mode === 'quick' ? (
        <View style={styles.quickCard}>
          <Text style={styles.quickTitle}>Feeling spontaneous?</Text>
          <Text style={styles.quickSub}>We&apos;ll pull a cohesive look from your {items.length} pieces in a tap.</Text>
          <Pressable testID="generate-quick-button" onPress={() => run('quick')} disabled={busy} style={[styles.primaryBtn, busy && styles.btnDisabled]}>
            {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="sparkles" size={18} color="#fff" />}
            <Text style={styles.primaryBtnText}>{outfit ? 'Generate another' : 'Generate a look'}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.planCard}>
          <Text style={styles.inputLabel}>What&apos;s the occasion?</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {OCCASIONS.map((o) => (
              <Pressable key={o} testID={`occasion-chip-${o}`} onPress={() => setOccasion(o)} style={[styles.chip, occasion === o && styles.chipActive]}>
                <Text style={[styles.chipText, occasion === o && styles.chipTextActive]}>{o}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.inputLabel}>Weather note (optional)</Text>
          <TextInput testID="weather-input" value={weather} onChangeText={setWeather} placeholder="e.g. cold and rainy, warm evening" placeholderTextColor="#B1AAA3" style={styles.input} />
          <Pressable testID="generate-plan-button" onPress={() => run('plan')} disabled={busy || !occasion} style={[styles.primaryBtn, { marginTop: 18 }, (busy || !occasion) && styles.btnDisabled]}>
            {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="sparkles" size={18} color="#fff" />}
            <Text style={styles.primaryBtnText}>Plan this look</Text>
          </Pressable>
        </View>
      )}

      {outfit && (
        <View style={{ marginTop: 20 }}>
          <OutfitCard outfit={outfit} loading={busy} saved={saved} onRegenerate={() => run(mode)} onSave={onSave} />
        </View>
      )}
    </KeyboardAwareScrollView>
  );
}

/* ---------------- Profile ---------------- */
function ProfileScreen({ name, items, counts, preferences, togglePref, onReset, insets }: any) {
  return (
    <ScrollView contentContainerStyle={[styles.profile, { paddingBottom: insets.bottom + 130 }]} showsVerticalScrollIndicator={false}>
      <View style={styles.profileCard}>
        <View style={styles.profileAvatar}><Text style={styles.profileAvatarText}>{(name || 'Y').slice(0, 1).toUpperCase()}</Text></View>
        <View style={styles.flex}>
          <Text style={styles.profileName}>{name || 'Your edit'}</Text>
          <Text style={styles.profileSub}>{items.length} pieces · {counts.filter((c: any) => c.count > 0).length} categories</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Style notes</Text>
      <Text style={styles.sectionSub}>Tap to refine how looks are chosen.</Text>
      <View style={[styles.chipWrap, { marginTop: 14 }]}>
        {STYLE_NOTES.map((note) => (
          <Pressable key={note} testID={`profile-style-${note}`} onPress={() => togglePref(note)} style={[styles.chip, preferences.includes(note) && styles.chipActive]}>
            <Text style={[styles.chipText, preferences.includes(note) && styles.chipTextActive]}>{note}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={[styles.sectionTitle, { marginTop: 30 }]}>Wardrobe stats</Text>
      <View style={styles.statsRow}>
        <View style={styles.statCard}><Text style={styles.statNum}>{items.length}</Text><Text style={styles.statLabel}>total pieces</Text></View>
        <View style={styles.statCard}><Text style={styles.statNum}>{counts.filter((c: any) => c.count > 0).length}</Text><Text style={styles.statLabel}>categories</Text></View>
      </View>
      <View style={styles.categoryList}>
        {counts.map((entry: any) => (
          <View key={entry.category} style={styles.categoryRow}>
            <Text style={styles.categoryName}>{entry.category}</Text>
            <View style={styles.categoryPill}><Text style={styles.categoryCount}>{entry.count}</Text></View>
          </View>
        ))}
      </View>

      <Pressable testID="reset-wardrobe-button" onPress={onReset} style={styles.resetBtn}>
        <Ionicons name="trash-outline" size={18} color={COLORS.error} /><Text style={styles.resetText}>Clear wardrobe data</Text>
      </Pressable>
    </ScrollView>
  );
}

function NavButton({ icon, label, active, onPress }: any) {
  return (
    <Pressable testID={`nav-${label.toLowerCase().replaceAll(' ', '-')}`} onPress={onPress} style={styles.navBtn}>
      <View style={[styles.navIcon, active && styles.navIconActive]}>
        <Ionicons name={icon} size={21} color={active ? '#fff' : COLORS.muted} />
      </View>
      <Text style={[styles.navLabel, active && styles.navLabelActive]}>{label}</Text>
    </Pressable>
  );
}

/* ---------------- Styles ---------------- */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  flex: { flex: 1 },
  splash: { flex: 1, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  splashBrand: { color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: -1 },

  header: { paddingHorizontal: 24, paddingBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  eyebrow: { color: COLORS.primary, fontSize: 11, letterSpacing: 2, fontWeight: '800', marginBottom: 5 },
  title: { color: COLORS.ink, fontSize: 32, fontWeight: '800', letterSpacing: -1 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.tint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: COLORS.primary, fontWeight: '800', fontSize: 16 },

  sectionRow: { paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: COLORS.ink, fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  sectionSub: { color: COLORS.muted, fontSize: 13, marginTop: 4 },

  grid: { paddingHorizontal: 20, paddingTop: 4 },
  gridRow: { gap: 14 },
  itemCard: { flex: 1, backgroundColor: COLORS.card, borderRadius: 20, overflow: 'hidden', marginBottom: 14, shadowColor: COLORS.primary, shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  pressedCard: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  itemImage: { width: '100%', aspectRatio: 0.85, backgroundColor: COLORS.tint },
  itemInfo: { padding: 12 },
  itemTitle: { color: COLORS.ink, fontWeight: '700', fontSize: 14 },
  itemMeta: { color: COLORS.muted, fontSize: 11, marginTop: 5, textTransform: 'capitalize' },

  fab: { position: 'absolute', right: 22, width: 60, height: 60, borderRadius: 30, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center', shadowColor: COLORS.primary, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  fabPressed: { transform: [{ scale: 0.94 }] },
  uploadPill: { position: 'absolute', left: 22, right: 92, height: 44, borderRadius: 22, backgroundColor: COLORS.ink, alignItems: 'center', justifyContent: 'center' },
  uploadPillText: { color: '#fff', fontWeight: '700', fontSize: 13 },

  empty: { marginTop: 20, minHeight: 380, borderRadius: 26, borderWidth: 1.5, borderColor: COLORS.border, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: COLORS.tint, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  emptyTitle: { color: COLORS.ink, fontSize: 22, fontWeight: '800' },
  emptySub: { color: COLORS.muted, textAlign: 'center', lineHeight: 22, fontSize: 14, marginTop: 8, maxWidth: 270 },
  outlineBtn: { marginTop: 22, borderWidth: 1.5, borderColor: COLORS.primary, borderRadius: 24, paddingHorizontal: 20, height: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  outlineText: { color: COLORS.primary, fontWeight: '700', fontSize: 14 },

  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { color: COLORS.muted },

  // outfit
  outfitScroll: { paddingHorizontal: 20, paddingTop: 6 },
  needMore: { marginTop: 20, borderRadius: 26, borderWidth: 1.5, borderColor: COLORS.border, borderStyle: 'dashed', alignItems: 'center', padding: 34 },
  segment: { flexDirection: 'row', backgroundColor: COLORS.tint, borderRadius: 16, padding: 5, gap: 5, marginBottom: 18 },
  segmentBtn: { flex: 1, height: 46, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  segmentActive: { backgroundColor: COLORS.primary },
  segmentText: { color: COLORS.muted, fontWeight: '700', fontSize: 14 },
  segmentTextActive: { color: '#fff' },
  quickCard: { backgroundColor: COLORS.card, borderRadius: 22, padding: 22, borderWidth: 1, borderColor: COLORS.border },
  quickTitle: { color: COLORS.ink, fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  quickSub: { color: COLORS.muted, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 20 },
  planCard: { backgroundColor: COLORS.card, borderRadius: 22, padding: 20, borderWidth: 1, borderColor: COLORS.border },

  // chips
  chipRow: { gap: 9, paddingVertical: 2, paddingRight: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  chip: { flexShrink: 0, paddingHorizontal: 16, height: 40, borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, alignItems: 'center', justifyContent: 'center' },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { color: COLORS.muted, fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },
  chipTextActive: { color: '#fff' },

  // inputs & buttons
  inputLabel: { color: COLORS.ink, fontWeight: '700', fontSize: 13, marginTop: 18, marginBottom: 10 },
  input: { height: 52, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, paddingHorizontal: 15, color: COLORS.ink, fontSize: 15 },
  primaryBtn: { height: 54, borderRadius: 27, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9, paddingHorizontal: 22 },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  btnDisabled: { opacity: 0.5 },
  dangerBtn: { marginTop: 12, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#F0DAC9', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  dangerText: { color: COLORS.error, fontWeight: '700', fontSize: 14 },
  textBtn: { minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  textBtnLabel: { color: COLORS.muted, fontWeight: '700' },

  // nav
  nav: { flexDirection: 'row', paddingHorizontal: 14, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.border, backgroundColor: COLORS.card, justifyContent: 'space-around', alignItems: 'center' },
  navBtn: { alignItems: 'center', justifyContent: 'center', minWidth: 72, gap: 5 },
  navIcon: { width: 46, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  navIconActive: { backgroundColor: COLORS.primary },
  navLabel: { fontSize: 10, color: COLORS.muted, fontWeight: '600' },
  navLabelActive: { color: COLORS.primary, fontWeight: '800' },

  // sheets & dialogs
  shade: { flex: 1, backgroundColor: 'rgba(44,40,37,0.4)', justifyContent: 'flex-end' },
  centerShade: { flex: 1, backgroundColor: 'rgba(44,40,37,0.45)', justifyContent: 'center', alignItems: 'center', padding: 28 },
  sheet: { backgroundColor: COLORS.bg, paddingHorizontal: 24, paddingTop: 12, borderTopLeftRadius: 30, borderTopRightRadius: 30, maxHeight: '90%' },
  grab: { width: 42, height: 5, borderRadius: 3, backgroundColor: COLORS.border, alignSelf: 'center', marginBottom: 18 },
  sheetTitle: { color: COLORS.ink, fontSize: 25, fontWeight: '800', marginBottom: 7 },
  sheetSub: { color: COLORS.muted, lineHeight: 21, marginBottom: 18, fontSize: 14 },
  option: { minHeight: 62, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, borderRadius: 18, paddingHorizontal: 14, marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 13 },
  optionIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: COLORS.tint, alignItems: 'center', justifyContent: 'center' },
  optionText: { flex: 1, color: COLORS.ink, fontWeight: '700', fontSize: 15 },
  editScroll: { paddingBottom: 16 },
  editPreview: { width: '100%', height: 180, borderRadius: 18, backgroundColor: COLORS.tint, marginBottom: 16 },
  dialog: { width: '100%', maxWidth: 360, backgroundColor: COLORS.bg, borderRadius: 26, padding: 24, alignItems: 'center' },
  dialogIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: COLORS.tint, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  dialogTitle: { color: COLORS.ink, fontSize: 21, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  dialogSub: { color: COLORS.muted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: 22 },

  // onboarding
  onboardScroll: { paddingHorizontal: 28, paddingTop: 20, flexGrow: 1 },
  mark: { width: 52, height: 52, borderRadius: 17, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 26 },
  onboardKicker: { color: COLORS.primary, fontSize: 11, letterSpacing: 1.8, fontWeight: '800' },
  hero: { color: COLORS.ink, fontSize: 42, lineHeight: 46, fontWeight: '800', letterSpacing: -1.5, marginTop: 16 },
  heroSub: { color: COLORS.muted, fontSize: 16, lineHeight: 24, marginTop: 16, maxWidth: 330 },
  heroArt: { alignItems: 'center', marginTop: 40 },
  artCircle: { width: 200, height: 200, borderRadius: 100, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-8deg' }] },
  artDot: { position: 'absolute', width: 22, height: 22, borderRadius: 11, backgroundColor: COLORS.green, top: 12, right: 54 },
  nameInput: { height: 56, backgroundColor: COLORS.card, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, marginTop: 26, paddingHorizontal: 16, fontSize: 16, color: COLORS.ink },
  permList: { marginTop: 28, gap: 14 },
  permRow: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, padding: 16 },
  permIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: COLORS.tint, alignItems: 'center', justifyContent: 'center' },
  permCopy: { flex: 1 },
  permTitle: { color: COLORS.ink, fontWeight: '700', fontSize: 15 },
  permSub: { color: COLORS.muted, fontSize: 13, marginTop: 3 },
  onboardFooter: { paddingHorizontal: 28, paddingTop: 12, gap: 10 },
  dots: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  dot: { height: 5, width: 18, borderRadius: 3, backgroundColor: COLORS.border },
  dotActive: { backgroundColor: COLORS.primary, width: 34 },

  // profile
  profile: { paddingHorizontal: 24, paddingTop: 6 },
  profileCard: { backgroundColor: COLORS.tint, borderRadius: 22, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 28 },
  profileAvatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  profileAvatarText: { color: '#fff', fontSize: 22, fontWeight: '800' },
  profileName: { color: COLORS.ink, fontSize: 19, fontWeight: '800' },
  profileSub: { color: COLORS.muted, fontSize: 13, marginTop: 4 },
  statsRow: { flexDirection: 'row', gap: 14, marginTop: 14, marginBottom: 18 },
  statCard: { flex: 1, backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, padding: 18 },
  statNum: { color: COLORS.primary, fontSize: 30, fontWeight: '800' },
  statLabel: { color: COLORS.muted, fontSize: 12, marginTop: 2 },
  categoryList: { borderTopWidth: 1, borderTopColor: COLORS.border, marginTop: 4 },
  categoryRow: { paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: COLORS.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  categoryName: { color: COLORS.ink, textTransform: 'capitalize', fontSize: 15, fontWeight: '600' },
  categoryPill: { minWidth: 34, height: 26, borderRadius: 13, backgroundColor: COLORS.tint, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  categoryCount: { color: COLORS.primary, fontWeight: '800', fontSize: 13 },
  resetBtn: { marginTop: 30, height: 52, borderRadius: 26, borderWidth: 1, borderColor: '#F0DAC9', backgroundColor: '#FBF1E9', flexDirection: 'row', gap: 9, alignItems: 'center', justifyContent: 'center' },
  resetText: { color: COLORS.error, fontWeight: '700', fontSize: 14 },

  // toast
  toast: { position: 'absolute', left: 20, right: 20, minHeight: 48, borderRadius: 16, backgroundColor: COLORS.ink, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
  toastSuccess: { backgroundColor: COLORS.green },
  toastWarn: { backgroundColor: COLORS.error },
  toastText: { color: '#fff', fontWeight: '700', fontSize: 14, flex: 1 },
});

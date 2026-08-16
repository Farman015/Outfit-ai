# Outfit AI — PRD

## Original problem statement
Wardrobe-planning mobile app. Users photograph/upload clothing; AI catalogs each item
(category, color, pattern, fabric, description). Users get AI outfit combinations from
ONLY items they own — on-demand ("Quick combo") or per occasion ("Plan a day": Uni, Work,
Date, Gym, Formal event, Casual hangout + optional weather). Screens: Onboarding, My
Wardrobe, Get an Outfit, My Combos calendar, Profile. Data MUST persist across sessions &
reinstalls; photos reliably retrievable. Warm editorial neutral palette + bold accent.
Don't paywall before 5 items + 1 combo. Don't let AI invent items.

## Architecture (chosen with user)
- **Frontend:** Expo SDK 54, expo-router, single main screen (`app/index.tsx`) with a
  state-driven 3-tab bottom nav. expo-image, expo-linear-gradient, expo-image-picker,
  react-native-keyboard-controller. Local KV via `@/src/utils/storage`.
- **Backend:** FastAPI (`/app/backend/server.py`), all routes `/api`-prefixed.
- **DB:** MongoDB (built-in, no keys) — collections `wardrobe`, `combos`. uuid string ids,
  `_id` never returned.
- **Storage:** Emergent Managed Object Storage via swappable wrapper `backend/storage.py`
  (path `outfit-ai/uploads/{device_id}/{uuid}.ext`). Served back through `/api/files/{path}`.
- **AI:** Gemini `gemini-2.5-flash` (vision + text) via Emergent universal key
  (`EMERGENT_LLM_KEY`) using `emergentintegrations`.
- **Sessions:** No auth. Auto-generated `device_id` (local storage) scopes all data.

## User personas
- Everyday person who owns clothes but struggles to combine them; wants quick, considered
  outfit ideas built only from their real wardrobe.

## Core requirements (static)
- Persistent wardrobe + combos across sessions/reinstalls; photos retrievable.
- AI catalog on upload (editable by user afterward).
- Outfit generation uses ONLY owned items; one-line reason; regenerate + save.
- Warm editorial neutral palette (#FDFBF7 bg, #8C6D53 primary, #D4A373 accent).

## Implemented (2026-08-16)
- Onboarding: welcome → name + style chips → camera/photo permission (contextual, non-blocking).
- My Wardrobe: lookbook grid, FAB add (camera/library), pull-to-refresh, empty state.
- Add flow: pick photo → base64 → `POST /api/wardrobe` → object storage + Gemini catalog → saved.
- Edit sheet: title/category/color editable + remove piece (KeyboardAwareScrollView).
- Get an Outfit: Quick combo + Plan a day (occasion chips + weather); shared `OutfitCard`
  (photos laid out + reason + Regenerate + Save). Gated until >=2 items.
- Save combo -> `POST /api/combos` (persisted; hydrated list available via `GET /api/combos`).
- Profile: editable style notes, wardrobe stats by category, clear-all (confirm dialog).
- Toasts instead of Alerts; permission "Open Settings" fallback.
- Backend tests: 13/13 pass (`/app/backend/tests/test_outfit_ai_api.py`).

## Backlog / remaining
- **P0 — My Combos calendar tab:** list/calendar of saved combos, assign a combo to a weekday
  (Mon–Sun), tap a day to see its planned outfit. (Backend `combos` already supports a `day` field.)
- **P1 — First-outfit milestone:** celebratory reveal after 5 items catalogued + 1 combo generated.
- **P1 — Wardrobe filters:** filter lookbook grid by category chip row.
- **P2 — Regenerate variety controls:** "more casual / dressier" nudge on OutfitCard.
- **P2 — Multi-item outfit layout polish:** richer flat-lay arrangement in OutfitCard.

## Next tasks
1. Build My Combos calendar tab (assign combos to weekdays).
2. Add first-outfit celebratory milestone.
3. Wardrobe category filter chips.

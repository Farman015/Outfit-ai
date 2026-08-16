# Outfit AI Product Requirements

## Problem statement
Outfit AI is a mobile wardrobe-planning app that catalogs a user's own clothing photos with Gemini and later creates outfit plans only from saved wardrobe items.

## Architecture
- Expo SDK 54 React Native mobile client with Expo Router.
- FastAPI backend on port 8001 for the server-side Gemini catalog boundary.
- Supabase Auth (anonymous sessions), Postgres metadata, and private Storage for durable wardrobe photos.
- AsyncStorage stores the onboarding completion state and anonymous Supabase session when configured.

## Personas
- Style-conscious people who want faster daily outfit decisions.
- Students and professionals building a visual lookbook from an existing wardrobe.

## Core requirements (static)
- Onboarding with welcome, name, style preferences, and on-demand permission requests.
- Wardrobe grid with photo capture/library import and editable AI metadata.
- Persistent wardrobe data and photos across app restarts.
- Outfit generation restricted to uploaded wardrobe items.
- Saved combos/calendar and profile stats/reset.

## Implemented — 2026-08-16
- Built editorial warm-neutral onboarding with name and style preference selection.
- Built wardrobe lookbook empty state, persistent Supabase data helpers, signed photo URL loading, upload rollback, and edit/reset helpers.
- Built add-photo sheet with camera/library options and permission requests only after selection.
- Built FastAPI `/api/catalog` Gemini gateway boundary with JSON validation, image size guard, and safe unconfigured response.
- Built profile stats and clear wardrobe controls.
- Added setup messaging when Supabase credentials are not yet present.
- Added Real/Mock data mode toggle in Profile; Real is the default, while **MOCKED** mode provides six embedded base64 sample pieces and a sample add flow for credential-free testing.
- Made the edit sheet scrollable on small screens and added stable test IDs for mock/edit controls.

## Prioritized backlog
- P0: Add Supabase project URL/key, enable anonymous auth, create `wardrobe_items` table and private `wardrobe` bucket policies.
- P0: Add server-side Gemini gateway URL/key configuration and verify successful cataloging.
- P1: Implement Quick combo and Plan a day outfit generation from saved items.
- P1: Implement saved combos, weekday assignment, and calendar view.
- P1: Add full metadata editor for pattern/fabric/description.
- P2: Add account linking for cross-device recovery and richer wardrobe filters.

## Next task list
1. Configure Supabase credentials and SQL policies.
2. Configure Gemini gateway environment variables on the backend.
3. Test upload → catalog → edit → restart persistence.
4. Build outfit planning and saved combo screens.
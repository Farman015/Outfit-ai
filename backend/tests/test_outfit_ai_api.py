"""Backend API tests for Outfit AI (device_id-scoped, no auth)."""
import base64
import io
import os
import uuid

import pytest
import requests
from PIL import Image, ImageDraw

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/")
DEVICE_A = f"TEST_device_{uuid.uuid4().hex[:8]}"
DEVICE_B = f"TEST_device_{uuid.uuid4().hex[:8]}"


def _make_clothing_jpeg(kind: str = "shirt") -> str:
    """Draw a simple but non-uniform 'clothing-like' image with real edges & textures."""
    img = Image.new("RGB", (512, 640), (245, 240, 232))
    d = ImageDraw.Draw(img)
    if kind == "shirt":
        # shirt body
        d.polygon([(120, 120), (392, 120), (430, 300), (400, 600), (112, 600), (82, 300)], fill=(60, 90, 140))
        # collar
        d.polygon([(220, 120), (256, 170), (292, 120)], fill=(245, 240, 232))
        # sleeves
        d.polygon([(120, 120), (60, 240), (100, 300), (170, 220)], fill=(50, 80, 130))
        d.polygon([(392, 120), (452, 240), (412, 300), (342, 220)], fill=(50, 80, 130))
        # button stripe
        for y in range(200, 560, 40):
            d.ellipse((250, y, 262, y + 12), fill=(230, 220, 200))
        # texture stripes
        for y in range(140, 600, 18):
            d.line((90, y, 420, y), fill=(45, 75, 125), width=1)
    else:  # pants
        d.rectangle((150, 120, 362, 240), fill=(30, 30, 60))
        d.polygon([(150, 240), (250, 240), (230, 620), (170, 620)], fill=(30, 30, 60))
        d.polygon([(262, 240), (362, 240), (342, 620), (282, 620)], fill=(30, 30, 60))
        for y in range(260, 600, 12):
            d.line((160, y, 350, y), fill=(20, 20, 50), width=1)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=88)
    return base64.b64encode(buf.getvalue()).decode()


@pytest.fixture(scope="module")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    yield s
    # cleanup both devices
    for d in (DEVICE_A, DEVICE_B):
        try:
            s.post(f"{BASE_URL}/api/wardrobe/reset", params={"device_id": d}, timeout=30)
        except Exception:
            pass


# ---- Health ----
def test_health_ok(api):
    r = api.get(f"{BASE_URL}/api/health", timeout=20)
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["ai_ready"] is True


# ---- Wardrobe upload / catalog ----
@pytest.fixture(scope="module")
def uploaded_shirt(api):
    payload = {"device_id": DEVICE_A, "image_base64": _make_clothing_jpeg("shirt"), "mime_type": "image/jpeg"}
    r = api.post(f"{BASE_URL}/api/wardrobe", json=payload, timeout=180)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(scope="module")
def uploaded_pants(api):
    payload = {"device_id": DEVICE_A, "image_base64": _make_clothing_jpeg("pants"), "mime_type": "image/jpeg"}
    r = api.post(f"{BASE_URL}/api/wardrobe", json=payload, timeout=180)
    assert r.status_code == 200, r.text
    return r.json()


def test_upload_returns_catalog_fields(uploaded_shirt):
    item = uploaded_shirt
    for k in ("id", "device_id", "title", "category", "color", "pattern", "fabric", "description", "storage_path"):
        assert k in item, f"missing key {k}"
    assert item["device_id"] == DEVICE_A
    assert item["category"] in ["top", "bottom", "shoes", "outerwear", "accessory"]
    assert item["storage_path"].startswith("outfit-ai/uploads/")


def test_upload_invalid_base64(api):
    r = api.post(f"{BASE_URL}/api/wardrobe",
                 json={"device_id": DEVICE_A, "image_base64": "@@not-base64@@", "mime_type": "image/jpeg"},
                 timeout=30)
    assert r.status_code == 400


def test_list_wardrobe_device_isolation(api, uploaded_shirt, uploaded_pants):
    r = api.get(f"{BASE_URL}/api/wardrobe", params={"device_id": DEVICE_A}, timeout=30)
    assert r.status_code == 200
    items = r.json()
    ids = {i["id"] for i in items}
    assert uploaded_shirt["id"] in ids and uploaded_pants["id"] in ids
    for it in items:
        assert it["device_id"] == DEVICE_A

    # Other device sees nothing from A
    r2 = api.get(f"{BASE_URL}/api/wardrobe", params={"device_id": DEVICE_B}, timeout=30)
    assert r2.status_code == 200
    assert all(i["id"] not in ids for i in r2.json())


def test_get_file_bytes(api, uploaded_shirt):
    r = api.get(f"{BASE_URL}/api/files/{uploaded_shirt['storage_path']}", timeout=60)
    assert r.status_code == 200
    assert r.headers.get("content-type", "").startswith("image/")
    assert len(r.content) > 500


# ---- Patch ----
def test_patch_updates_and_persists(api, uploaded_shirt):
    r = api.patch(f"{BASE_URL}/api/wardrobe/{uploaded_shirt['id']}",
                  json={"title": "TEST_Renamed", "color": "oat", "category": "top"}, timeout=30)
    assert r.status_code == 200
    updated = r.json()
    assert updated["title"] == "TEST_Renamed"
    assert updated["color"] == "oat"

    # verify via list
    r2 = api.get(f"{BASE_URL}/api/wardrobe", params={"device_id": DEVICE_A}, timeout=30)
    match = next((x for x in r2.json() if x["id"] == uploaded_shirt["id"]), None)
    assert match and match["title"] == "TEST_Renamed"


def test_patch_invalid_category_400(api, uploaded_shirt):
    r = api.patch(f"{BASE_URL}/api/wardrobe/{uploaded_shirt['id']}",
                  json={"category": "hat"}, timeout=30)
    assert r.status_code == 400


# ---- Generate ----
def test_generate_400_when_fewer_than_two(api):
    r = api.post(f"{BASE_URL}/api/outfit/generate",
                 json={"device_id": DEVICE_B, "mode": "quick"}, timeout=30)
    assert r.status_code == 400


def test_generate_quick_uses_only_real_items(api, uploaded_shirt, uploaded_pants):
    r = api.post(f"{BASE_URL}/api/outfit/generate",
                 json={"device_id": DEVICE_A, "mode": "quick"}, timeout=90)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["mode"] == "quick"
    assert isinstance(data["reason"], str) and len(data["reason"]) > 0
    valid_ids = {uploaded_shirt["id"], uploaded_pants["id"]}
    for it in data["items"]:
        assert it["id"] in valid_ids


def test_generate_plan_with_occasion(api, uploaded_shirt, uploaded_pants):
    r = api.post(f"{BASE_URL}/api/outfit/generate",
                 json={"device_id": DEVICE_A, "mode": "plan", "occasion": "Work", "weather": "cool morning"},
                 timeout=90)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["mode"] == "plan"
    assert data["occasion"] == "Work"
    valid_ids = {uploaded_shirt["id"], uploaded_pants["id"]}
    assert data["items"] and all(it["id"] in valid_ids for it in data["items"])


# ---- Combos ----
def test_save_and_list_combo_with_hydrated_items(api, uploaded_shirt, uploaded_pants):
    payload = {
        "device_id": DEVICE_A,
        "item_ids": [uploaded_shirt["id"], uploaded_pants["id"]],
        "reason": "TEST_combo reason",
        "occasion": "Work",
        "mode": "plan",
    }
    r = api.post(f"{BASE_URL}/api/combos", json=payload, timeout=30)
    assert r.status_code == 200
    combo = r.json()
    assert combo["id"] and combo["name"] == "Work"

    r2 = api.get(f"{BASE_URL}/api/combos", params={"device_id": DEVICE_A}, timeout=30)
    assert r2.status_code == 200
    combos = r2.json()
    match = next((c for c in combos if c["id"] == combo["id"]), None)
    assert match, "saved combo not returned"
    assert len(match["items"]) == 2
    assert {i["id"] for i in match["items"]} == {uploaded_shirt["id"], uploaded_pants["id"]}


# ---- Delete and Reset ----
def test_delete_single_item(api):
    payload = {"device_id": DEVICE_A, "image_base64": _make_clothing_jpeg("pants"), "mime_type": "image/jpeg"}
    r = api.post(f"{BASE_URL}/api/wardrobe", json=payload, timeout=180)
    assert r.status_code == 200
    victim = r.json()

    d = api.delete(f"{BASE_URL}/api/wardrobe/{victim['id']}", timeout=30)
    assert d.status_code == 200

    r2 = api.get(f"{BASE_URL}/api/wardrobe", params={"device_id": DEVICE_A}, timeout=30)
    assert victim["id"] not in {i["id"] for i in r2.json()}


def test_reset_clears_wardrobe_and_combos(api):
    r = api.post(f"{BASE_URL}/api/wardrobe/reset", params={"device_id": DEVICE_A}, timeout=30)
    assert r.status_code == 200
    r2 = api.get(f"{BASE_URL}/api/wardrobe", params={"device_id": DEVICE_A}, timeout=30)
    assert r2.json() == []
    r3 = api.get(f"{BASE_URL}/api/combos", params={"device_id": DEVICE_A}, timeout=30)
    assert r3.json() == []

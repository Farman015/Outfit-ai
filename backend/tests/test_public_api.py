import os
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL") or "https://outfit-genius-491.preview.emergentagent.com"

def test_health():
    r=requests.get(f"{BASE_URL}/api/", timeout=20)
    assert r.status_code == 200
    data=r.json()
    assert data["message"] == "Outfit AI backend"
    assert data["catalog_ready"] is False

def test_catalog_unconfigured():
    r=requests.post(f"{BASE_URL}/api/catalog", json={"image_base64":"aGVsbG8=","mime_type":"image/jpeg"}, timeout=20)
    assert r.status_code == 503
    assert "not configured" in r.json()["detail"]

def test_catalog_validation():
    r=requests.post(f"{BASE_URL}/api/catalog", json={}, timeout=20)
    assert r.status_code == 422

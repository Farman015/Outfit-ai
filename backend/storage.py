"""
Object storage abstraction for Outfit AI.

This is a thin, SWAPPABLE wrapper around Emergent Managed Object Storage.
To move to S3 / Supabase Storage / your own bucket later, re-implement
`put_object` and `get_object` here — nothing else in the app changes.
"""
import os

import requests

STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
APP_NAME = os.environ.get("APP_NAME", "outfit-ai")

_storage_key = None


def _init_storage(force: bool = False):
    """Call once; returns a reusable storage_key. Idempotent."""
    global _storage_key
    if _storage_key and not force:
        return _storage_key
    emergent_key = os.environ.get("EMERGENT_LLM_KEY")  # read lazily (after load_dotenv)
    resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": emergent_key}, timeout=30)
    resp.raise_for_status()
    _storage_key = resp.json()["storage_key"]
    return _storage_key


def init_storage():
    return _init_storage()


def put_object(path: str, data: bytes, content_type: str) -> dict:
    """Upload bytes. Returns {"path","size","etag"}. Overwrites silently."""
    key = _init_storage()
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data,
        timeout=120,
    )
    if resp.status_code == 503:
        # stale storage_key -> reset and retry once
        key = _init_storage(force=True)
        resp = requests.put(
            f"{STORAGE_URL}/objects/{path}",
            headers={"X-Storage-Key": key, "Content-Type": content_type},
            data=data,
            timeout=120,
        )
    resp.raise_for_status()
    return resp.json()


def get_object(path: str) -> tuple[bytes, str]:
    """Download. Returns (content_bytes, content_type)."""
    key = _init_storage()
    resp = requests.get(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key},
        timeout=60,
    )
    if resp.status_code == 503:
        key = _init_storage(force=True)
        resp = requests.get(
            f"{STORAGE_URL}/objects/{path}",
            headers={"X-Storage-Key": key},
            timeout=60,
        )
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")


def object_path(device_id: str, uid: str, ext: str) -> str:
    """{app}/uploads/{device}/{uuid}.{ext} — no leading slash, UUID filename."""
    return f"{APP_NAME}/uploads/{device_id}/{uid}.{ext}"

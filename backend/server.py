import base64
import binascii
import json
import logging
import os
import random
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.responses import Response
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from starlette.middleware.cors import CORSMiddleware

from emergentintegrations.llm.chat import ImageContent, LlmChat, UserMessage

import storage as objstore

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("outfit-ai")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")

CATEGORIES = ["top", "bottom", "shoes", "outerwear", "accessory"]

app = FastAPI(title="Outfit AI")
api_router = APIRouter(prefix="/api")


# ---------- Models ----------
class WardrobeItem(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    device_id: str
    title: str = "Untitled piece"
    category: str = "top"
    color: str = ""
    pattern: str = ""
    fabric: str = ""
    description: str = ""
    storage_path: str
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class UploadRequest(BaseModel):
    device_id: str
    image_base64: str
    mime_type: str = "image/jpeg"


class UpdateItemRequest(BaseModel):
    title: Optional[str] = None
    category: Optional[str] = None
    color: Optional[str] = None
    pattern: Optional[str] = None
    fabric: Optional[str] = None
    description: Optional[str] = None


class GenerateRequest(BaseModel):
    device_id: str
    mode: str = "quick"  # quick | plan
    occasion: Optional[str] = None
    weather: Optional[str] = None


class SaveComboRequest(BaseModel):
    device_id: str
    item_ids: List[str]
    reason: str = ""
    occasion: Optional[str] = None
    mode: str = "quick"
    name: Optional[str] = None


# ---------- Helpers ----------
def _public_item(doc: dict) -> dict:
    doc.pop("_id", None)
    return doc


def _extract_json(text: str) -> dict:
    text = text.strip()
    text = re.sub(r"^```(?:json)?", "", text).strip()
    text = re.sub(r"```$", "", text).strip()
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if match:
        text = match.group(0)
    return json.loads(text)


async def _catalog_image(image_base64: str) -> dict:
    """Ask Gemini to catalog a clothing photo -> structured dict."""
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"catalog-{uuid.uuid4()}",
        system_message=(
            "You are a fashion cataloguing assistant. You look at a single clothing item photo "
            "and describe it precisely. Never invent details you cannot see."
        ),
    ).with_model("gemini", GEMINI_MODEL)

    prompt = (
        "Catalog this single clothing item. Respond with ONLY a JSON object (no markdown) with keys:\n"
        '  "title": short 2-3 word name (e.g. "Linen shirt"),\n'
        '  "category": one of ["top","bottom","shoes","outerwear","accessory"],\n'
        '  "color": the dominant color in plain words (e.g. "oat", "navy"),\n'
        '  "pattern": e.g. "solid", "striped", "checked", "floral",\n'
        '  "fabric": best guess of fabric (e.g. "cotton", "denim", "leather"),\n'
        '  "description": one warm editorial sentence about the piece.\n'
        "Return valid JSON only."
    )
    message = UserMessage(text=prompt, file_contents=[ImageContent(image_base64=image_base64)])
    raw = await chat.send_message(message)
    data = _extract_json(raw)
    category = str(data.get("category", "top")).lower().strip()
    if category not in CATEGORIES:
        category = "top"
    return {
        "title": str(data.get("title", "Untitled piece"))[:40],
        "category": category,
        "color": str(data.get("color", ""))[:30],
        "pattern": str(data.get("pattern", ""))[:30],
        "fabric": str(data.get("fabric", ""))[:30],
        "description": str(data.get("description", ""))[:200],
    }


async def _generate_outfit(items: List[dict], mode: str, occasion: Optional[str], weather: Optional[str]) -> dict:
    """Ask Gemini to pick an outfit using ONLY the given items. Falls back locally."""
    catalog_lines = [
        f'- id:{it["id"]} | {it.get("category")} | {it.get("title")} | color:{it.get("color")} | '
        f'pattern:{it.get("pattern")} | fabric:{it.get("fabric")}'
        for it in items
    ]
    valid_ids = {it["id"] for it in items}
    context = f"Occasion: {occasion or 'everyday'}. Weather: {weather or 'unspecified'}."
    seed = random.randint(1, 100000)

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"outfit-{uuid.uuid4()}",
        system_message=(
            "You are a personal stylist. You build outfits ONLY from the exact items provided. "
            "You must never reference an item id that is not in the list."
        ),
    ).with_model("gemini", GEMINI_MODEL).with_params(temperature=0.9)

    prompt = (
        f"Here is the user's wardrobe (variation seed {seed}):\n"
        + "\n".join(catalog_lines)
        + f"\n\n{context}\n\n"
        "Build ONE cohesive outfit. Rules:\n"
        "- Pick exactly one 'top' and one 'bottom' if available.\n"
        "- Pick one 'shoes' if available.\n"
        "- Optionally add one 'outerwear' and/or one 'accessory' if it suits the look.\n"
        "- Use ONLY item ids from the list above. Never invent items.\n"
        'Respond with ONLY JSON: {"item_ids": ["..."], "reason": "one warm editorial sentence '
        'explaining why this works"}.'
    )
    try:
        raw = await chat.send_message(UserMessage(text=prompt))
        data = _extract_json(raw)
        chosen = [i for i in data.get("item_ids", []) if i in valid_ids]
        reason = str(data.get("reason", "")).strip()
        if chosen:
            return {"item_ids": chosen, "reason": reason or "A considered combination from your wardrobe."}
    except Exception:
        logger.exception("Outfit generation via LLM failed; using local fallback")

    # Local fallback: one per category, still only real items
    fallback: List[str] = []
    for cat in ["top", "bottom", "shoes", "outerwear", "accessory"]:
        matches = [it for it in items if it.get("category") == cat]
        if matches:
            fallback.append(random.choice(matches)["id"])
    if not fallback:
        fallback = [random.choice(items)["id"]]
    return {"item_ids": fallback, "reason": "A clean everyday pairing pulled straight from your wardrobe."}


# ---------- Routes ----------
@api_router.get("/")
async def root():
    return {"message": "Outfit AI backend", "ai_ready": bool(EMERGENT_LLM_KEY)}


@api_router.get("/health")
async def health():
    return {"status": "ok", "ai_ready": bool(EMERGENT_LLM_KEY)}


@api_router.post("/wardrobe")
async def add_wardrobe_item(req: UploadRequest):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=503, detail="AI is not configured.")
    try:
        raw_bytes = base64.b64decode(req.image_base64)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="Invalid image data.")
    if len(raw_bytes) > 12_000_000:
        raise HTTPException(status_code=413, detail="Image is too large.")

    ext = "png" if "png" in req.mime_type else "jpg"
    uid = str(uuid.uuid4())
    path = objstore.object_path(req.device_id, uid, ext)

    try:
        await run_in_threadpool(objstore.put_object, path, raw_bytes, req.mime_type)
    except Exception:
        logger.exception("Object storage upload failed")
        raise HTTPException(status_code=502, detail="Could not store the photo. Please try again.")

    try:
        catalog = await _catalog_image(req.image_base64)
    except Exception:
        logger.exception("Catalog failed")
        catalog = {"title": "Untitled piece", "category": "top", "color": "", "pattern": "", "fabric": "", "description": ""}

    item = WardrobeItem(device_id=req.device_id, storage_path=path, **catalog)
    await db.wardrobe.insert_one(item.model_dump())
    return item.model_dump()


@api_router.get("/wardrobe")
async def list_wardrobe(device_id: str):
    docs = await db.wardrobe.find({"device_id": device_id}).sort("created_at", -1).to_list(1000)
    return [_public_item(d) for d in docs]


@api_router.patch("/wardrobe/{item_id}")
async def update_wardrobe_item(item_id: str, req: UpdateItemRequest):
    updates = {k: v for k, v in req.model_dump().items() if v is not None}
    if "category" in updates and updates["category"] not in CATEGORIES:
        raise HTTPException(status_code=400, detail="Invalid category.")
    if updates:
        await db.wardrobe.update_one({"id": item_id}, {"$set": updates})
    doc = await db.wardrobe.find_one({"id": item_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Item not found.")
    return _public_item(doc)


@api_router.delete("/wardrobe/{item_id}")
async def delete_wardrobe_item(item_id: str):
    await db.wardrobe.delete_one({"id": item_id})
    return {"ok": True}


@api_router.post("/wardrobe/reset")
async def reset_wardrobe(device_id: str):
    await db.wardrobe.delete_many({"device_id": device_id})
    await db.combos.delete_many({"device_id": device_id})
    return {"ok": True}


@api_router.get("/files/{path:path}")
async def get_file(path: str):
    try:
        content, content_type = await run_in_threadpool(objstore.get_object, path)
    except Exception:
        raise HTTPException(status_code=404, detail="File not found.")
    return Response(content=content, media_type=content_type, headers={"Cache-Control": "public, max-age=31536000"})


@api_router.post("/outfit/generate")
async def generate_outfit(req: GenerateRequest):
    items = await db.wardrobe.find({"device_id": req.device_id}).to_list(1000)
    items = [_public_item(d) for d in items]
    if len(items) < 2:
        raise HTTPException(status_code=400, detail="Add at least 2 pieces to generate an outfit.")
    result = await _generate_outfit(items, req.mode, req.occasion, req.weather)
    chosen_items = [it for it in items if it["id"] in result["item_ids"]]
    # preserve the order the stylist chose
    order = {i: n for n, i in enumerate(result["item_ids"])}
    chosen_items.sort(key=lambda it: order.get(it["id"], 99))
    return {"items": chosen_items, "reason": result["reason"], "occasion": req.occasion, "mode": req.mode}


@api_router.post("/combos")
async def save_combo(req: SaveComboRequest):
    combo = {
        "id": str(uuid.uuid4()),
        "device_id": req.device_id,
        "item_ids": req.item_ids,
        "reason": req.reason,
        "occasion": req.occasion,
        "mode": req.mode,
        "name": req.name or (req.occasion.title() if req.occasion else "Saved look"),
        "day": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.combos.insert_one(dict(combo))
    combo.pop("_id", None)
    return combo


@api_router.get("/combos")
async def list_combos(device_id: str):
    docs = await db.combos.find({"device_id": device_id}).sort("created_at", -1).to_list(1000)
    combos = [_public_item(d) for d in docs]
    # hydrate items for each combo
    for combo in combos:
        item_docs = await db.wardrobe.find({"id": {"$in": combo.get("item_ids", [])}}).to_list(50)
        combo["items"] = [_public_item(d) for d in item_docs]
    return combos


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    try:
        await run_in_threadpool(objstore.init_storage)
        logger.info("Object storage initialised")
    except Exception:
        logger.exception("Object storage init failed at startup")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()

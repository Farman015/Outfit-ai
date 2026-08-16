from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timezone
import json
import httpx


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# Define Models
class StatusCheck(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class StatusCheckCreate(BaseModel):
    client_name: str

# Add your routes to the router instead of directly to app
@api_router.get("/")
async def root():
    return {"message": "Outfit AI backend", "catalog_ready": bool(os.getenv("EMERGENT_LLM_BASE_URL"))}


class CatalogRequest(BaseModel):
    image_base64: str
    mime_type: str = "image/jpeg"


class CatalogResponse(BaseModel):
    catalog: dict


@api_router.post("/catalog", response_model=CatalogResponse)
async def catalog_item(request: CatalogRequest):
    """Catalog one wardrobe photo through the server-side Gemini gateway."""
    gateway = os.getenv("EMERGENT_LLM_BASE_URL")
    key = os.getenv("EMERGENT_LLM_KEY")
    if not gateway or not key:
        raise HTTPException(status_code=503, detail="AI cataloging is not configured yet.")
    if len(request.image_base64) > 18_000_000:
        raise HTTPException(status_code=413, detail="Image is too large. Please choose a smaller photo.")
    prompt = (
        "Catalog this clothing photo. Return JSON only with keys: title, category, color, "
        "pattern, fabric, description. Category must be one of top, bottom, shoes, outerwear, accessory. "
        "Do not invent details that are not visible."
    )
    payload = {
        "model": os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
        "temperature": 0.1,
        "response_format": {"type": "json_object"},
        "messages": [{"role": "user", "content": [
            {"type": "text", "text": prompt},
            {"type": "image_url", "image_url": {"url": f"data:{request.mime_type};base64,{request.image_base64}"}},
        ]}],
    }
    try:
        async with httpx.AsyncClient(timeout=60) as http:
            response = await http.post(
                f"{gateway.rstrip('/')}/chat/completions",
                json=payload,
                headers={"Authorization": f"Bearer {key}"},
            )
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        return {"catalog": json.loads(content)}
    except (httpx.HTTPError, KeyError, json.JSONDecodeError) as exc:
        logger.exception("Catalog request failed")
        raise HTTPException(status_code=502, detail="The AI catalog response was unavailable.") from exc

@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(input: StatusCheckCreate):
    status_dict = input.dict()
    status_obj = StatusCheck(**status_dict)
    _ = await db.status_checks.insert_one(status_obj.dict())
    return status_obj

@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks():
    status_checks = await db.status_checks.find().to_list(1000)
    return [StatusCheck(**status_check) for status_check in status_checks]

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()

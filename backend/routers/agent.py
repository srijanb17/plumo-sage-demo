import json
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from services.claude_agent import stream_agent_response
from services.intacct_client import get_client_for_org

router = APIRouter(prefix="/agent", tags=["agent"])

SSE_HEADERS = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}


class ChatRequest(BaseModel):
    messages: list[dict]
    org_id: str


@router.post("/chat")
async def chat(req: ChatRequest):
    return StreamingResponse(
        stream_agent_response(req.messages, req.org_id),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )


@router.get("/start/{org_id}")
async def start(org_id: str):
    """Initial message that kicks off the close journey."""
    messages = [
        {
            "role": "user",
            "content": (
                "I just connected my Sage Intacct account. "
                "It's March 31 — end of month. What's blocking my close?"
            ),
        }
    ]
    return StreamingResponse(
        stream_agent_response(messages, org_id),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )

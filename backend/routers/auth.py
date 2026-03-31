"""
Sage Intacct OAuth 2.0 flow.

Flow:
  1. GET /auth/intacct          → redirects user to Sage authorization page
  2. GET /auth/intacct/callback → exchanges code for token, stores in session
  3. GET /auth/intacct/demo     → bypasses OAuth, loads demo org (for sandbox demo)
  4. GET /auth/intacct/status   → returns whether connected

In production:
  - Tokens stored in DynamoDB sage-connections table, keyed by org_id
  - org_id comes from Sage's JWT after auth
In demo mode:
  - org_id = "pear-health-labs-demo", token = "demo-token"
"""

import os
import secrets
from fastapi import APIRouter, Request, Response
from fastapi.responses import RedirectResponse, JSONResponse

router = APIRouter(prefix="/auth", tags=["auth"])

INTACCT_AUTH_URL = "https://www.intacct.com/ia/oauth2/authorize"
INTACCT_TOKEN_URL = "https://www.intacct.com/ia/oauth2/token"

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")
DEMO_MODE = os.getenv("DEMO_MODE", "true").lower() == "true"


@router.get("/intacct")
async def start_oauth(request: Request):
    """Redirect user to Sage Intacct authorization page."""
    if DEMO_MODE:
        # In demo mode, skip OAuth and go straight to demo org
        return RedirectResponse(f"{FRONTEND_URL}/dashboard?org_id=pear-health-labs-demo&demo=true")

    state = secrets.token_urlsafe(16)
    request.session["oauth_state"] = state

    params = {
        "response_type": "code",
        "client_id": os.environ["INTACCT_CLIENT_ID"],
        "redirect_uri": os.environ["INTACCT_REDIRECT_URI"],
        "state": state,
        "scope": "full_access",
    }
    query_string = "&".join(f"{k}={v}" for k, v in params.items())
    return RedirectResponse(f"{INTACCT_AUTH_URL}?{query_string}")


@router.get("/intacct/callback")
async def oauth_callback(request: Request, code: str, state: str):
    """Exchange authorization code for access token."""
    # Validate state
    if state != request.session.get("oauth_state"):
        return JSONResponse({"error": "Invalid state"}, status_code=400)

    import httpx
    async with httpx.AsyncClient() as http:
        token_response = await http.post(
            INTACCT_TOKEN_URL,
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": os.environ["INTACCT_REDIRECT_URI"],
                "client_id": os.environ["INTACCT_CLIENT_ID"],
                "client_secret": os.environ["INTACCT_CLIENT_SECRET"],
            },
        )

    if token_response.status_code != 200:
        return JSONResponse({"error": "Token exchange failed"}, status_code=400)

    token_data = token_response.json()
    org_id = token_data.get("company_id", "unknown")

    # TODO: store token_data in DynamoDB sage-connections table
    # dynamodb.put_item(TableName=..., Item={"org_id": org_id, **token_data})

    # Store org_id in session for this user
    request.session["org_id"] = org_id

    return RedirectResponse(f"{FRONTEND_URL}/dashboard?org_id={org_id}")


@router.get("/intacct/demo")
async def connect_demo(request: Request):
    """Skip OAuth — connect to demo org with mock PEAR data."""
    request.session["org_id"] = "pear-health-labs-demo"
    return JSONResponse({"org_id": "pear-health-labs-demo", "demo": True})


@router.get("/intacct/status")
async def connection_status(request: Request):
    org_id = request.session.get("org_id")
    if not org_id:
        return JSONResponse({"connected": False})
    return JSONResponse({"connected": True, "org_id": org_id, "demo": DEMO_MODE})


@router.post("/intacct/disconnect")
async def disconnect(request: Request):
    request.session.clear()
    return JSONResponse({"disconnected": True})

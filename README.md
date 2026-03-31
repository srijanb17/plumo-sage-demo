# Plumo — Sage Intacct AI Agent Demo

## Running locally

### Backend
```bash
cd backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
# Add your ANTHROPIC_API_KEY to .env
uvicorn main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev   # runs on http://localhost:5173
```

Open http://localhost:5173, click **Connect Sage Intacct (Demo)**.

## Switching to real Sage credentials
1. Set `DEMO_MODE=false` in `backend/.env`
2. Fill in `INTACCT_SENDER_ID`, `INTACCT_CLIENT_ID`, `INTACCT_CLIENT_SECRET`
3. The OAuth "Connect with real credentials" button on the home page triggers the real flow

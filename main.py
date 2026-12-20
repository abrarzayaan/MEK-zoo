import uvicorn
from backend.brand import APP_NAME, APP_TAGLINE

if __name__ == "__main__":
    print("=" * 60)
    print(f">> {APP_NAME} — {APP_TAGLINE} Starting...")
    print(">> Backend API at: http://localhost:8000")
    print(">> API Docs at:    http://localhost:8000/docs")
    print("=" * 60)
    uvicorn.run("backend.app:app", host="0.0.0.0", port=8000, reload=True)

import os
import uvicorn
from backend.brand import APP_NAME, APP_TAGLINE

if __name__ == "__main__":
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8000"))
    reload_enabled = os.getenv("DEBUG", "false").lower() in ("1", "true", "yes")

    print("=" * 60)
    print(f">> {APP_NAME} — {APP_TAGLINE} Starting...")
    print(f">> Backend API at: http://{host}:{port}")
    if reload_enabled:
        print(f">> API Docs at:    http://{host}:{port}/docs (DEBUG mode)")
    print("=" * 60)
    uvicorn.run("backend.app:app", host=host, port=port, reload=reload_enabled)

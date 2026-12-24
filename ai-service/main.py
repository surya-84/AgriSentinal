import os
import uvicorn
from app.main import app

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("AI_SERVICE_PORT","8001")), access_log=False)

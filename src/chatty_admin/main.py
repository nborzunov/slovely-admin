from __future__ import annotations

import logging

import uvicorn

from chatty_admin.admin.app import create_admin_app
from chatty_admin.client.rest import AdminRestClient
from chatty_admin.config import Settings

logging.basicConfig(
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger(__name__)


def main() -> None:
    settings = Settings.from_env()
    rest = AdminRestClient(settings)
    app = create_admin_app(settings, rest)
    logger.info("Chatty Admin listening on port %s", settings.port)
    uvicorn.run(app, host="0.0.0.0", port=settings.port, log_level="info")


if __name__ == "__main__":
    main()

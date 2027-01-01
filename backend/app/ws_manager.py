from collections import defaultdict
from fastapi import WebSocket


class PondWebSocketHub:
    """Broadcasts updates strictly isolated by pond_id."""

    def __init__(self) -> None:
        self._connections: dict[str, list[WebSocket]] = defaultdict(list)

    async def connect(self, pond_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[pond_id].append(websocket)

    def disconnect(self, pond_id: str, websocket: WebSocket) -> None:
        if pond_id in self._connections and websocket in self._connections[pond_id]:
            self._connections[pond_id].remove(websocket)

    async def broadcast_to_pond(self, pond_id: str, message: dict) -> None:
        dead: list[WebSocket] = []
        for ws in list(self._connections.get(pond_id, [])):
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(pond_id, ws)

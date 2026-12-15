import { DurableObject } from "cloudflare:workers";
import {
  pageSize,
  validCell,
  type DirectoryEvent,
  type PlaceCell,
} from "../shared/directory";

type Session = { id: string; cell?: PlaceCell; offset?: number };
type Member = {
  ws: WebSocket;
  session: Session;
  sent?: number;
  window: number;
  count: number;
};
function send(m: Member, message: DirectoryEvent) {
  try {
    if (m.ws.readyState === WebSocket.OPEN) m.ws.send(JSON.stringify(message));
  } catch {
    m.ws.close(1011, "Connection lost");
  }
}

// One subscription per connected tab even while it observes four map cells.
// No database, periodic scans, global movement feed or server-side game loop.
export class Online extends DurableObject<Env> {
  private members = new Map<string, Member>();
  private pending = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
    for (const ws of ctx.getWebSockets()) {
      const session = ws.deserializeAttachment() as Session;
      if (session.cell && ws.readyState === WebSocket.OPEN)
        this.members.set(session.id, { ws, session, window: 0, count: 0 });
    }
  }

  async fetch(req: Request) {
    const id = req.headers.get("X-Flyer")!;
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id });
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: {
        "Sec-WebSocket-Protocol": req.headers.get("Sec-WebSocket-Protocol")!,
      },
    });
  }

  // A player only receives the area names for the page they're looking at.
  // The opaque session key also lets an approaching client recognise the peer
  // when its local cell starts sending precise nearby tracks.
  private page(m: Member, all: Member[]) {
    const offset = Math.min(
      m.session.offset ?? 0,
      Math.max(0, Math.floor((all.length - 2) / pageSize) * pageSize),
    );
    const places: [string, string][] = [];
    let index = 0;
    for (const peer of all) {
      if (peer === m) continue;
      if (index++ < offset) continue;
      places.push([peer.session.id, peer.session.cell!.area]);
      if (places.length === pageSize) break;
    }
    send(m, { page: { offset, places } });
  }
  private schedule() {
    if (this.pending || !this.members.size) return;
    this.pending = true;
    setTimeout(() => {
      this.pending = false;
      const all = Array.from(this.members.values());
      for (const m of all) {
        if (m.sent !== all.length) {
          send(m, { total: all.length });
          m.sent = all.length;
        }
        if (m.session.offset !== undefined) this.page(m, all);
      }
    }, 950);
  }
  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > 180)
      return ws.close(1009, "Oversized");
    const session = ws.deserializeAttachment() as Session;
    let m = this.members.get(session.id);
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return ws.close(1007, "Bad JSON");
    }
    if (!session.cell) {
      if (!validCell(msg?.at)) return ws.close(1008, "Missing area");
      m?.ws.close(1000, "Reconnected");
      m = { ws, session, count: 0, window: 0 };
      this.members.set(session.id, m);
      send(m, { total: this.members.size });
      m.sent = this.members.size;
    }
    if (m?.ws !== ws) return ws.close(1000, "Replaced");
    const now = Date.now();
    if (now - m.window >= 1000) {
      m.window = now;
      m.count = 0;
    }
    if (++m.count > 10) return ws.close(1008, "Rate limit");
    const s = m.session;
    if (validCell(msg?.at)) {
      const { area, x, y, z } = msg.at;
      const changed = s.cell?.area !== area;
      s.cell = { area, x, y, z };
      if (changed && this.members.size > 1) this.schedule();
    } else if (
      Number.isSafeInteger(msg?.list) &&
      msg.list >= -1 &&
      msg.list <= 32768
    ) {
      s.offset = msg.list === -1 ? undefined : msg.list;
      if (s.offset !== undefined)
        this.page(m, Array.from(this.members.values()));
    } else if (
      typeof msg?.find === "string" &&
      /^[a-f0-9]{20}$/.test(msg.find) &&
      msg.find !== s.id
    ) {
      send(m, {
        found: msg.find,
        cell: this.members.get(msg.find)?.session.cell,
      });
      return;
    } else return ws.close(1008, "Bad request");
    ws.serializeAttachment(s);
  }

  webSocketClose(ws: WebSocket) {
    const { id } = ws.deserializeAttachment() as Session;
    const current = this.members.get(id);
    if (current && current.ws !== ws) return;
    this.members.delete(id);
    this.schedule();
  }
  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }
}

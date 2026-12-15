import { DurableObject } from "cloudflare:workers";
import {
  cellAt,
  cellPattern,
  cellsAt,
  horizon,
  namedRange,
  range,
  intervalFor,
  viewLimit,
  validState,
  type FlightState,
  type Track,
  type Delta,
} from "../shared/flight";

export { Online } from "./online";

type Session = {
  id: string;
  cell: string;
  idle?: boolean;
  seen: number;
  last?: FlightState;
  window: number;
  count: number;
};
type Contact = {
  distance: number;
  sent: number;
  sequence: number;
  mode?: FlightState["mode"];
  skin?: FlightState["skin"];
  band: number;
};
type Client = {
  socket: WebSocket;
  session: Session;
  visible: Map<string, Contact>;
  interval?: number;
};
const reject = (status: number) => new Response(null, { status });
const primary = (c: Client) => {
  const s = c.session.last;
  return s && cellAt(s.x, s.z) === c.session.cell;
};
function track(s: FlightState, d: number): Track {
  if (d <= namedRange) return s;
  const coarse = (n: number) => Math.round(n / 25) * 25;
  return {
    ...s,
    x: coarse(s.x),
    y: coarse(s.y),
    z: coarse(s.z),
    yaw: Math.round(s.yaw * 8) / 8,
    pitch: 0,
    roll: 0,
    speed: 0,
    paused: false,
    distant: true,
  };
}
function send(c: Client, packet: Delta) {
  try {
    c.socket.send(JSON.stringify(packet));
  } catch {
    c.socket.close(1011, "Connection lost");
  }
}

// Only the cell containing a bird publishes it. Neighbouring cells receive a
// lower-frequency observer position to filter their own birds at the border.
export class WorldCell extends DurableObject<Env> {
  private clients = new Map<WebSocket, Client>();
  private nextSweep = 0;
  private restored = false;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
    for (const socket of ctx.getWebSockets()) {
      const session = socket.deserializeAttachment() as Session | null;
      if (!session?.cell || socket.readyState !== WebSocket.OPEN) continue;
      this.clients.set(socket, { socket, session, visible: new Map() });
      this.restored = true;
    }
  }
  async fetch(req: Request) {
    const cell = new URL(req.url).searchParams.get("cell")!;
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const session: Session = {
      id: req.headers.get("X-Flyer")!,
      cell,
      seen: Date.now(),
      window: Date.now(),
      count: 0,
    };
    server.serializeAttachment(session);
    this.clients.set(server, { session, socket: server, visible: new Map() });
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: {
        "Sec-WebSocket-Protocol": req.headers.get("Sec-WebSocket-Protocol")!,
      },
    });
  }

  // Reconcile this observer on movement. Only membership or a changed
  // position is sent. A stationary bird must also appear to a moving observer.
  private refresh(c: Client, now: number) {
    const own = c.session.last;
    if (!own) return;
    let nearest = Infinity;
    const sources: { actor: Client; d: number }[] = [];
    const publishing = primary(c);
    for (const other of this.clients.values()) {
      if (other === c || !other.session.last) continue;
      const active = primary(other);
      if (!active && !publishing) continue;
      const d = range(own, other.session.last);
      nearest = Math.min(nearest, d);
      if (active && d <= horizon && !c.session.idle && !other.session.idle)
        sources.push({ actor: other, d });
    }
    if (sources.length > viewLimit)
      sources.sort(
        (a, b) =>
          a.d - b.d || a.actor.session.id.localeCompare(b.actor.session.id),
      );
    const keep = new Set<string>();
    const updates: NonNullable<Delta["updates"]> = [];
    for (const { actor, d } of sources.slice(0, viewLimit)) {
      keep.add(actor.session.id);
      const state = this.observe(c, actor, d, now);
      if (state) updates.push([actor.session.id, state]);
    }
    const gone = [];
    for (const id of c.visible.keys())
      if (!keep.has(id)) {
        gone.push(id);
        c.visible.delete(id);
      }
    const interval =
      nearest === Infinity
        ? 0
        : Math.max(publishing ? 0 : 800, intervalFor(nearest));
    const message: Delta = { t: "sky" };
    if (c.interval === undefined) {
      message.self = c.session.id;
      message.reset = true;
    }
    // A lone client can travel silently for minutes. Request a new sample
    // before exposing it to a new observer, including after hibernation.
    if (!interval && !c.session.idle) {
      c.session.idle = true;
      c.socket.serializeAttachment(c.session);
    }
    if (interval !== c.interval) {
      message.interval = c.interval = interval;
      if (interval && c.session.idle) message.sample = true;
    }
    if (updates.length) message.updates = updates;
    if (gone.length) message.gone = gone;
    if (message.interval !== undefined || updates.length || gone.length)
      send(c, message);
  }

  private observe(c: Client, actor: Client, d: number, now: number) {
    const { last: s, id } = actor.session;
    if (!s) return;
    const old = c.visible.get(id),
      band = intervalFor(d);
    if (
      old &&
      old.band === band &&
      old.mode === s.mode &&
      old.skin === s.skin
    ) {
      old.distance = d;
      if (
        old.sequence === s.sequence ||
        (now - old.sent < band - 25 && !s.paused && s.speed > 0)
      )
        return;
    }
    c.visible.set(id, {
      distance: d,
      sequence: s.sequence,
      band,
      mode: s.mode,
      skin: s.skin,
      sent: now,
    });
    return track(s, d);
  }
  private update(c: Client, now: number, topology: boolean) {
    if (this.restored || topology) {
      this.restored = false;
      for (const viewer of this.clients.values()) this.refresh(viewer, now);
      return;
    }
    this.refresh(c, now);
    const active = primary(c),
      { last, id } = c.session;
    if (!last) return;
    for (const viewer of this.clients.values()) {
      if (viewer === c || !viewer.session.last || viewer.session.idle) continue;
      const d = range(viewer.session.last, last);
      if (!active && !primary(viewer)) continue;
      // A newly close observer should immediately speed up an idle publisher.
      if (primary(viewer) && intervalFor(d) < (viewer.interval || Infinity)) {
        viewer.interval = intervalFor(d);
        send(viewer, { t: "sky", interval: viewer.interval });
      }
      if (!active) continue;
      const prev = viewer.visible.get(id);
      if (d > horizon) {
        if (prev) this.refresh(viewer, now);
        continue;
      }
      if (!prev && viewer.visible.size >= viewLimit) {
        if ([...viewer.visible.values()].some((v) => v.distance > d))
          this.refresh(viewer, now);
        continue;
      }
      const state = this.observe(viewer, c, d, now);
      if (state) send(viewer, { t: "sky", updates: [[id, state]] });
    }
  }
  private sweep(now: number) {
    if (now < this.nextSweep) return;
    this.nextSweep = now + 15000;
    for (const [socket, c] of this.clients) {
      const beat =
        this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0;
      if (
        socket.readyState !== WebSocket.OPEN ||
        now - Math.max(beat, c.session.seen) > 80000
      ) {
        this.clients.delete(socket);
        if (socket.readyState === WebSocket.OPEN)
          socket.close(1001, "Inactive");
        this.restored = true;
      }
    }
  }
  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > 512)
      return ws.close(1009, "Oversized");
    const now = Date.now();
    this.sweep(now);
    const c = this.clients.get(ws);
    if (!c) return;
    const s = c.session;
    s.seen = now;
    if (now - s.window >= 1000) {
      s.window = now;
      s.count = 0;
    }
    if (++s.count > 12) return ws.close(1008, "Rate limit");
    let state: unknown;
    try {
      state = JSON.parse(raw);
    } catch {
      return ws.close(1007, "Bad JSON");
    }
    if (!validState(state) || !cellsAt(state.x, state.z).includes(s.cell))
      return ws.close(1008, "Invalid flight");
    if (state.sequence <= (s.last?.sequence ?? -1)) {
      ws.serializeAttachment(s);
      return;
    }
    const waking = s.idle;
    s.idle = false;
    const first = !s.last,
      wasPrimary = primary(c);
    if (first) {
      for (const [socket, prev] of this.clients)
        if (socket !== ws && prev.session.id === s.id && prev.session.last) {
          this.clients.delete(socket);
          socket.close(1000, "Reconnected");
        }
    }
    const { sequence, time, x, y, z, yaw, pitch, roll, speed, paused } = state;
    s.last = {
      version: 1,
      mode: state.mode,
      skin: state.skin,
      sequence,
      time,
      x,
      y,
      z,
      yaw,
      pitch,
      roll,
      speed,
      paused,
    };
    ws.serializeAttachment(s);
    this.update(c, now, first || !!waking || wasPrimary !== primary(c));
  }
  webSocketClose(ws: WebSocket) {
    if (!this.clients.delete(ws)) return;
    for (const c of this.clients.values()) this.refresh(c, Date.now());
  }
  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const cell = url.searchParams.get("cell") ?? "";
    const online = url.pathname === "/api/online" && !url.search;
    if (
      !online &&
      (url.pathname !== "/api/flight" ||
        !cellPattern.test(cell) ||
        url.searchParams.size !== 1)
    )
      return reject(404);
    if (
      req.method !== "GET" ||
      req.headers.get("Upgrade")?.toLowerCase() !== "websocket"
    )
      return reject(426);
    if (req.headers.get("Origin") !== url.origin) return reject(403);
    // A random per-page token works over LAN HTTP too. Only its digest is
    // shared with other players. No account, cookies or token in the URL.
    const token = req.headers.get("Sec-WebSocket-Protocol") ?? "";
    if (!/^dali\.[a-f0-9]{32}$/.test(token)) return reject(400);
    const hash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(token),
    );
    const id = Array.from(new Uint8Array(hash, 0, 10), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join("");
    const proxy = new Request(req);
    proxy.headers.set("X-Flyer", id);
    if (online) return env.ONLINE.getByName("dali").fetch(proxy);
    return env.CELLS.getByName("dali-" + cell).fetch(proxy);
  },
} satisfies ExportedHandler<Env>;

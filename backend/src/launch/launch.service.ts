import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleDestroy,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, createHmac, timingSafeEqual } from "crypto";
import type { Response } from "express";

export type LaunchPhase = "idle" | "countdown" | "playing" | "completed";
export type ClientRole = "button" | "video" | "admin";

interface SseClient {
  id: number;
  role: ClientRole;
  res: Response;
}

function clampInt(value: unknown, fallback: number, min: number, max: number) {
  const num = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function validateRedirectUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

@Injectable()
export class LaunchService implements OnModuleDestroy {
  private readonly clients = new Map<number, SseClient>();
  private nextClientId = 1;
  private countdownTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout;
  private readonly attempts = new Map<string, { count: number; resetAt: number }>();

  private state = {
    phase: "idle" as LaunchPhase,
    seq: 1,
    roundId: "1",
    countdownStartedAt: null as number | null,
    countdownEndsAt: null as number | null,
    playingStartedAt: null as number | null,
    completedAt: null as number | null,
    countdownSeconds: clampInt(process.env.LAUNCH_COUNTDOWN_SECONDS, 3, 0, 10),
    redirectUrl:
      validateRedirectUrl(process.env.LAUNCH_REDIRECT_URL) ||
      "https://gass.konaweselatankab.go.id/login",
    autoRedirectSeconds: clampInt(
      process.env.LAUNCH_AUTO_REDIRECT_SECONDS,
      8,
      0,
      60,
    ),
    fallbackDurationSeconds: clampInt(
      process.env.LAUNCH_FALLBACK_DURATION_SECONDS,
      12,
      4,
      120,
    ),
  };

  constructor() {
    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients.values()) {
        try {
          client.res.write(": heartbeat\n\n");
        } catch {
          this.clients.delete(client.id);
        }
      }
    }, 15_000);
    if (typeof this.heartbeatTimer.unref === "function") {
      this.heartbeatTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    clearInterval(this.heartbeatTimer);
    for (const client of this.clients.values()) {
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
  }

  private get requirePin(): boolean {
    return String(process.env.LAUNCH_REQUIRE_PIN ?? "false").toLowerCase() === "true";
  }

  private get launchPin(): string {
    return String(process.env.LAUNCH_PIN ?? "").trim();
  }

  private get secret(): string {
    const raw = String(
      process.env.LAUNCH_SESSION_SECRET || process.env.JWT_ACCESS_SECRET || "",
    ).trim();
    return createHash("sha256").update(`gass-launch:${raw}`).digest("hex");
  }

  private signToken(): string {
    const exp = Date.now() + 12 * 60 * 60 * 1000;
    const payload = Buffer.from(JSON.stringify({ exp, scope: "launch" })).toString(
      "base64url",
    );
    const sig = createHmac("sha256", this.secret).update(payload).digest("base64url");
    return `${payload}.${sig}`;
  }

  isAuthenticated(token?: string | null): boolean {
    if (!this.requirePin) return true;
    if (!token || typeof token !== "string") return false;
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;
    const expected = createHmac("sha256", this.secret)
      .update(payload)
      .digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
    try {
      const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      return parsed?.scope === "launch" && Number(parsed?.exp) > Date.now();
    } catch {
      return false;
    }
  }

  assertAuth(token?: string | null) {
    if (!this.isAuthenticated(token)) {
      throw new UnauthorizedException("PIN operator diperlukan.");
    }
  }

  authStatus(token?: string | null) {
    return {
      authenticated: this.isAuthenticated(token),
      pinRequired: this.requirePin,
      pinConfigured: this.launchPin.length > 0,
    };
  }

  login(pinRaw: unknown, ip: string) {
    if (!this.requirePin) {
      return { ok: true, authenticated: true, requirePin: false, token: this.signToken() };
    }
    const configured = this.launchPin;
    if (!configured) {
      throw new HttpException(
        "LAUNCH_PIN belum dikonfigurasi pada server.",
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const now = Date.now();
    const record = this.attempts.get(ip);
    if (record && record.resetAt > now && record.count >= 5) {
      throw new HttpException(
        "Terlalu banyak percobaan PIN gagal. Coba lagi dalam beberapa menit.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const expectedHash = createHash("sha256").update(configured).digest();
    const providedHash = createHash("sha256").update(String(pinRaw ?? "").trim()).digest();
    if (!timingSafeEqual(expectedHash, providedHash)) {
      const next =
        !record || record.resetAt <= now
          ? { count: 1, resetAt: now + 10 * 60 * 1000 }
          : { count: record.count + 1, resetAt: record.resetAt };
      this.attempts.set(ip, next);
      throw new UnauthorizedException("PIN operator tidak valid.");
    }
    this.attempts.delete(ip);
    return { ok: true, authenticated: true, requirePin: true, token: this.signToken() };
  }

  getConnections() {
    let video = 0;
    let button = 0;
    let admin = 0;
    for (const c of this.clients.values()) {
      if (c.role === "video") video++;
      else if (c.role === "button") button++;
      else admin++;
    }
    return { video, button, admin, total: video + button + admin };
  }

  snapshot() {
    const now = Date.now();
    return {
      ...this.state,
      startedAt: this.state.playingStartedAt,
      serverNow: now,
      serverTime: now,
      media: {
        available: true,
        url: "/media/launch.webm",
        filename: "launch.webm",
        sizeBytes: 72_270_000,
      },
      connected: this.getConnections(),
    };
  }

  private broadcast() {
    const data = `event: state\ndata: ${JSON.stringify(this.snapshot())}\n\n`;
    for (const client of this.clients.values()) {
      try {
        client.res.write(data);
      } catch {
        this.clients.delete(client.id);
      }
    }
  }

  subscribe(roleRaw: string | undefined, res: Response) {
    const role: ClientRole =
      roleRaw === "video" || roleRaw === "button" ? roleRaw : "admin";
    const id = this.nextClientId++;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    this.clients.set(id, { id, role, res });
    this.broadcast();
    res.on("close", () => {
      this.clients.delete(id);
      this.broadcast();
    });
  }

  trigger(immediate = false) {
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer);
      this.countdownTimer = null;
    }
    const now = Date.now();
    this.state.seq++;
    this.state.roundId = String(this.state.seq);
    if (immediate || this.state.countdownSeconds <= 0) {
      this.state.phase = "playing";
      this.state.countdownStartedAt = null;
      this.state.countdownEndsAt = null;
      this.state.playingStartedAt = now;
      this.state.completedAt = null;
      this.broadcast();
      return this.snapshot();
    }
    const ms = this.state.countdownSeconds * 1000;
    this.state.phase = "countdown";
    this.state.countdownStartedAt = now;
    this.state.countdownEndsAt = now + ms;
    this.state.playingStartedAt = null;
    this.state.completedAt = null;
    this.broadcast();
    this.countdownTimer = setTimeout(() => {
      this.countdownTimer = null;
      if (this.state.phase === "countdown") {
        this.state.seq++;
        this.state.phase = "playing";
        this.state.playingStartedAt = Date.now();
        this.broadcast();
      }
    }, ms);
    return this.snapshot();
  }

  complete() {
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer);
      this.countdownTimer = null;
    }
    this.state.seq++;
    this.state.phase = "completed";
    this.state.completedAt = Date.now();
    this.broadcast();
    return this.snapshot();
  }

  videoEnded(roundId?: string) {
    if (this.state.phase === "playing" && (!roundId || roundId === this.state.roundId)) {
      return this.complete();
    }
    return this.snapshot();
  }

  reset() {
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer);
      this.countdownTimer = null;
    }
    this.state.seq++;
    this.state.phase = "idle";
    this.state.countdownStartedAt = null;
    this.state.countdownEndsAt = null;
    this.state.playingStartedAt = null;
    this.state.completedAt = null;
    this.broadcast();
    return this.snapshot();
  }

  updateSettings(body: Record<string, unknown>) {
    if (body.countdownSeconds !== undefined) {
      this.state.countdownSeconds = clampInt(
        body.countdownSeconds,
        this.state.countdownSeconds,
        0,
        10,
      );
    }
    if (body.autoRedirectSeconds !== undefined) {
      this.state.autoRedirectSeconds = clampInt(
        body.autoRedirectSeconds,
        this.state.autoRedirectSeconds,
        0,
        60,
      );
    }
    if (body.redirectUrl !== undefined) {
      const valid = validateRedirectUrl(body.redirectUrl);
      if (!valid) {
        throw new BadRequestException("URL redirect harus diawali http:// atau https://.");
      }
      this.state.redirectUrl = valid;
    }
    this.state.seq++;
    this.broadcast();
    return this.snapshot();
  }
}

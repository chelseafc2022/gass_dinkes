import { Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

/**
 * Rate-limit guard that:
 * - Tracks `/auth/login` per (client IP + identifier) so brute-force protection
 *   stays strict per account while allowing many participants on the same
 *   training-room Wi-Fi / NAT IP to log in simultaneously.
 * - Tracks all other endpoints per client IP (using real IP when behind Nginx).
 */
@Injectable()
export class GassThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const ip =
      (Array.isArray(req.ips) && req.ips.length > 0 ? req.ips[0] : req.ip) ||
      req.socket?.remoteAddress ||
      "unknown";

    const url = String(req.originalUrl || req.url || "");
    if (req.method === "POST" && url.includes("/auth/login")) {
      const rawId =
        typeof req.body?.identifier === "string"
          ? req.body.identifier.trim().toLowerCase().replace(/\s+/g, "")
          : "";
      if (rawId) {
        return `${ip}:login:${rawId.slice(0, 100)}`;
      }
    }

    return ip;
  }
}

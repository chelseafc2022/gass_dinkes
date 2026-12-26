import {
  Body,
  Controller,
  Get,
  Headers,
  Ip,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { Public } from "../auth/security";
import { LaunchService } from "./launch.service";

function extractToken(auth?: string): string | null {
  if (!auth) return null;
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : auth.trim();
}

@Public()
@Controller("launch")
export class LaunchController {
  constructor(private readonly launch: LaunchService) {}

  @Get("state")
  state() {
    return this.launch.snapshot();
  }

  @Get("events")
  events(@Query("role") role: string | undefined, @Res() res: Response) {
    this.launch.subscribe(role, res);
  }

  @Get("auth/me")
  me(@Headers("authorization") auth?: string) {
    return this.launch.authStatus(extractToken(auth));
  }

  @Post("auth/login")
  login(@Body() body: { pin?: string }, @Ip() ip: string) {
    return this.launch.login(body?.pin, ip || "unknown");
  }

  @Post("auth/logout")
  logout() {
    return { ok: true };
  }

  @Post("launch")
  trigger(
    @Body() body: { immediate?: boolean },
    @Headers("authorization") auth?: string,
  ) {
    this.launch.assertAuth(extractToken(auth));
    return { ok: true, state: this.launch.trigger(Boolean(body?.immediate)) };
  }

  @Post("video-ended")
  videoEnded(@Body() body: { roundId?: string }) {
    return { ok: true, state: this.launch.videoEnded(body?.roundId) };
  }

  @Post("complete")
  complete(@Headers("authorization") auth?: string) {
    this.launch.assertAuth(extractToken(auth));
    return { ok: true, state: this.launch.complete() };
  }

  @Post("reset")
  reset(@Headers("authorization") auth?: string) {
    this.launch.assertAuth(extractToken(auth));
    return { ok: true, state: this.launch.reset() };
  }

  @Post("settings")
  settings(
    @Body() body: Record<string, unknown>,
    @Headers("authorization") auth?: string,
  ) {
    this.launch.assertAuth(extractToken(auth));
    return { ok: true, state: this.launch.updateSettings(body ?? {}) };
  }
}

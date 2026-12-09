import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { JwtService } from "@nestjs/jwt";
import { randomUUID } from "crypto";
import * as fs from "fs/promises";
import * as path from "path";
import type { Request, Response } from "express";
import { z } from "zod";
import { CurrentUser, Menu, Public } from "../auth/security";
import { PrismaService } from "../prisma/prisma.service";
import { ROLES, type Actor } from "../common/policy";

const TARGET_ROLES = ["ALL", ...ROLES] as const;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const UPLOAD_DIR = path.resolve(process.cwd(), "uploads", "manual-books");

const metaSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional().default(""),
  targetRole: z.enum(TARGET_ROLES).default("OPERATOR_PUSKESMAS"),
});

function assertPdfFile(file: { originalname: string; mimetype: string; buffer: Buffer; size: number }) {
  if (!file || !file.buffer || file.size === 0) {
    throw new BadRequestException("File PDF wajib diunggah.");
  }
  if (file.size > MAX_PDF_BYTES) {
    throw new BadRequestException("Ukuran file PDF maksimal 20 MB.");
  }
  const magic = file.buffer.subarray(0, 5).toString("ascii");
  if (magic !== "%PDF-") {
    throw new BadRequestException("File yang diunggah harus berupa dokumen PDF yang valid.");
  }
}

function safePdfName(name: string) {
  const base = path.basename(name || "manual-book.pdf").replace(/[^\w.\- ]+/g, "_");
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

@Controller("manual-books")
export class ManualBookController {
  constructor(
    private db: PrismaService,
    private jwt: JwtService,
  ) {}

  private assertAdmin(u: Actor) {
    if (u.role !== "ADMIN_DINKES") {
      throw new ForbiddenException("Hanya Admin Dinkes yang dapat mengelola manual book.");
    }
  }

  @Get()
  async list(@CurrentUser() u: Actor, @Query("role") role?: string) {
    const filterRole = role?.trim();
    const where =
      filterRole === "mine"
        ? { OR: [{ targetRole: u.role }, { targetRole: "ALL" }] }
        : filterRole && (TARGET_ROLES as readonly string[]).includes(filterRole)
          ? { targetRole: filterRole }
          : undefined;

    return this.db.manualBook.findMany({
      where,
      orderBy: { updatedAt: "desc" },
    });
  }

  @Get(":id/ticket")
  async ticket(@CurrentUser() u: Actor, @Param("id") id: string) {
    const item = await this.db.manualBook.findUnique({ where: { id } });
    if (!item) throw new NotFoundException("Manual book tidak ditemukan.");
    const ticket = await this.jwt.signAsync(
      { sub: u.id, bookId: id, type: "manual_ticket" },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: "120s" },
    );
    return { ticket, expiresIn: 120 };
  }

  @Public()
  @Get(":id/file")
  async file(
    @Param("id") id: string,
    @Query("ticket") ticket: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const authToken =
      req.cookies?.gass_access ||
      req.headers.authorization?.replace(/^Bearer\s+/i, "").trim();

    let authorized = false;
    if (ticket) {
      try {
        const payload = await this.jwt.verifyAsync(ticket, {
          secret: process.env.JWT_ACCESS_SECRET,
        });
        authorized = payload?.type === "manual_ticket" && payload?.bookId === id;
      } catch {
        authorized = false;
      }
    } else if (authToken) {
      try {
        const payload = await this.jwt.verifyAsync(authToken, {
          secret: process.env.JWT_ACCESS_SECRET,
        });
        authorized = payload?.type === "access" && !!payload?.sub;
      } catch {
        authorized = false;
      }
    }

    if (!authorized) {
      throw new UnauthorizedException("Akses dokumen tidak sah atau sudah kedaluwarsa.");
    }

    const item = await this.db.manualBook.findUnique({ where: { id } });
    if (!item) throw new NotFoundException("Manual book tidak ditemukan.");

    const filePath = path.join(UPLOAD_DIR, path.basename(item.storedName));
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundException("Berkas PDF tidak ditemukan di penyimpanan.");
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${safePdfName(item.fileName)}"`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.sendFile(filePath);
  }

  @Menu("manual_book")
  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_PDF_BYTES } }))
  async create(
    @CurrentUser() u: Actor,
    @Body() body: unknown,
    @UploadedFile() file: { originalname: string; mimetype: string; buffer: Buffer; size: number },
  ) {
    this.assertAdmin(u);
    const meta = metaSchema.parse(body);
    assertPdfFile(file);

    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const storedName = `${randomUUID()}.pdf`;
    await fs.writeFile(path.join(UPLOAD_DIR, storedName), file.buffer);

    const created = await this.db.manualBook.create({
      data: {
        title: meta.title,
        description: meta.description || null,
        targetRole: meta.targetRole,
        fileName: safePdfName(file.originalname),
        storedName,
        fileSize: file.size,
        uploadedBy: u.name,
      },
    });

    await this.db.auditLog.create({
      data: {
        userId: u.id,
        action: "CREATE_MANUAL_BOOK",
        entity: "manualBook",
        entityId: created.id,
        details: JSON.stringify({ title: created.title, targetRole: created.targetRole }),
      },
    });

    return created;
  }

  @Menu("manual_book")
  @Put(":id")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_PDF_BYTES } }))
  async update(
    @CurrentUser() u: Actor,
    @Param("id") id: string,
    @Body() body: unknown,
    @UploadedFile() file?: { originalname: string; mimetype: string; buffer: Buffer; size: number },
  ) {
    this.assertAdmin(u);
    const existing = await this.db.manualBook.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Manual book tidak ditemukan.");

    const meta = metaSchema.parse(body);
    let storedName = existing.storedName;
    let fileName = existing.fileName;
    let fileSize = existing.fileSize;

    if (file && file.size > 0) {
      assertPdfFile(file);
      await fs.mkdir(UPLOAD_DIR, { recursive: true });
      storedName = `${randomUUID()}.pdf`;
      await fs.writeFile(path.join(UPLOAD_DIR, storedName), file.buffer);
      fileName = safePdfName(file.originalname);
      fileSize = file.size;

      await fs.unlink(path.join(UPLOAD_DIR, path.basename(existing.storedName))).catch(() => {});
    }

    const updated = await this.db.manualBook.update({
      where: { id },
      data: {
        title: meta.title,
        description: meta.description || null,
        targetRole: meta.targetRole,
        fileName,
        storedName,
        fileSize,
        uploadedBy: u.name,
      },
    });

    await this.db.auditLog.create({
      data: {
        userId: u.id,
        action: "UPDATE_MANUAL_BOOK",
        entity: "manualBook",
        entityId: updated.id,
        details: JSON.stringify({ title: updated.title, targetRole: updated.targetRole }),
      },
    });

    return updated;
  }

  @Menu("manual_book")
  @Delete(":id")
  async remove(@CurrentUser() u: Actor, @Param("id") id: string) {
    this.assertAdmin(u);
    const existing = await this.db.manualBook.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Manual book tidak ditemukan.");

    await this.db.manualBook.delete({ where: { id } });
    await fs.unlink(path.join(UPLOAD_DIR, path.basename(existing.storedName))).catch(() => {});

    await this.db.auditLog.create({
      data: {
        userId: u.id,
        action: "DELETE_MANUAL_BOOK",
        entity: "manualBook",
        entityId: id,
        details: JSON.stringify({ title: existing.title }),
      },
    });

    return { ok: true };
  }
}

import { Module, Controller, Get } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";
import { GassThrottlerGuard } from "./auth/gass-throttler.guard";
import { PrismaService } from "./prisma/prisma.service";
import { AccessGuard, Public } from "./auth/security";
import { AuthController } from "./auth/auth.controller";
import { AuthService } from "./auth/auth.service";
import { EgovService } from "./auth/egov.service";
import { MasterController } from "./master/master.controller";
import { MasterService } from "./master/master.service";
import { ThresholdService } from "./master/threshold.service";
import { ReportsController } from "./reports/reports.controller";
import { ReportsService } from "./reports/reports.service";
import { AdminController } from "./admin/admin.controller";
import { ManualBookController } from "./admin/manual-book.controller";
import { NotificationsService } from "./notifications/notifications.service";
import { LaunchController } from "./launch/launch.controller";
import { LaunchService } from "./launch/launch.service";
import { DesaController } from "./desa/desa.controller";
import { BludController } from "./blud/blud.controller";
@Controller("health")
class HealthController {
  @Public() @Get() health() {
    return { status: "ok", service: "GASS" };
  }
}
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.register({}),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 600 }]),
  ],
  controllers: [
    HealthController,
    AuthController,
    DesaController,
    BludController,
    MasterController,
    ReportsController,
    AdminController,
    ManualBookController,
    LaunchController,
  ],
  providers: [
    PrismaService,
    AuthService,
    EgovService,
    MasterService,
    ThresholdService,
    ReportsService,
    NotificationsService,
    LaunchService,
    { provide: APP_GUARD, useClass: GassThrottlerGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
export class AppModule {}

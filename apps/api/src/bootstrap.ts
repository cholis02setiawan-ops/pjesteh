import type { INestApplication } from "@nestjs/common";
import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix("api");
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const config = app.get(ConfigService);
  const origins = (config.get<string>("CORS_ORIGIN") ?? "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins, credentials: true });
}

/**
 * Fail fast on unsafe production configuration instead of silently running
 * with the development JWT secret.
 */
export function assertProductionConfig(config: ConfigService): void {
  if ((config.get<string>("NODE_ENV") ?? "development") !== "production") return;

  const secret = config.get<string>("JWT_SECRET") ?? "";
  if (secret.length < 32 || /change-me|dev-only/i.test(secret)) {
    throw new Error(
      "JWT_SECRET must be set to a random value of at least 32 characters in production",
    );
  }
}

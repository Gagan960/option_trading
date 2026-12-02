import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  const webOrigin = config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3000';
  const port = Number(config.get<string>('PORT') ?? 4000);

  // Allow requests from Next.js
  app.enableCors({
    origin: webOrigin,
    credentials: true,
  });

  await app.listen(port);

  console.log(`OptionLens API running on http://localhost:${port}`);
}

void bootstrap();

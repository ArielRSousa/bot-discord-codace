import { bootstrapApp, type BootstrappedApp } from './bootstrap';
import { createLogger, sanitizeError } from './config/logger';

function getProcessSecrets(): string[] {
  return [process.env.DISCORD_TOKEN ?? '', process.env.DATABASE_URL ?? ''].filter(
    (value) => value.length > 0,
  );
}

function createFallbackLogger() {
  return createLogger({
    env: process.env.APP_ENV === 'production' ? 'production' : 'development',
    secrets: getProcessSecrets(),
  });
}

async function main(): Promise<void> {
  let app: BootstrappedApp | undefined;

  const handleShutdownSignal = (signal: NodeJS.Signals): void => {
    void (async () => {
      try {
        if (app) {
          app.logger.info('Sinal de encerramento recebido; iniciando shutdown gracioso', {
            signal,
          });
          await app.shutdown();
        }
        process.exit(0);
      } catch (error) {
        const secrets = app
          ? [app.env.DISCORD_TOKEN, app.env.DATABASE_URL]
          : getProcessSecrets();
        const logger = app?.logger ?? createFallbackLogger();

        logger.error('Erro ao encerrar aplicação graciosamente', {
          signal,
          error: sanitizeError(error, secrets),
        });
        process.exit(1);
      }
    })();
  };

  process.once('SIGINT', () => handleShutdownSignal('SIGINT'));
  process.once('SIGTERM', () => handleShutdownSignal('SIGTERM'));

  try {
    app = bootstrapApp();
    await app.start();
  } catch (error) {
    const secrets = app
      ? [app.env.DISCORD_TOKEN, app.env.DATABASE_URL]
      : getProcessSecrets();
    const logger = app?.logger ?? createFallbackLogger();

    logger.error('Falha fatal ao inicializar aplicação', {
      error: sanitizeError(error, secrets),
    });

    if (app) {
      await app.shutdown();
    }

    process.exit(1);
  }
}

void main();

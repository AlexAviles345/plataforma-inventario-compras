import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { RefreshSessionService } from './refresh-session.service';

const FIRST_RUN_DELAY_MS = 60_000;
const PURGE_INTERVAL_MS = 60 * 60_000;

/**
 * Tarea periódica que elimina familias de sesión vencidas, conforme al
 * estándar de sesiones. Los temporizadores no mantienen vivo el proceso.
 */
@Injectable()
export class RefreshSessionPurger
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(RefreshSessionPurger.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly sessions: RefreshSessionService) {}

  onApplicationBootstrap(): void {
    const first = setTimeout(() => void this.run(), FIRST_RUN_DELAY_MS);
    const periodic = setInterval(() => void this.run(), PURGE_INTERVAL_MS);
    first.unref();
    periodic.unref();
    this.timers = [first, periodic];
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  async run(): Promise<void> {
    try {
      const removed = await this.sessions.purgeExpired();
      if (removed > 0)
        this.logger.log(`Sesiones renovables vencidas eliminadas: ${removed}`);
    } catch (error) {
      this.logger.warn(
        `No se pudo purgar sesiones vencidas: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
  }
}

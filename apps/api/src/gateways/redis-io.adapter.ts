import { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { ServerOptions } from 'socket.io';

export class RedisIoAdapter extends IoAdapter {
  private readonly redisLogger = new Logger(RedisIoAdapter.name);
  private adapterConstructor: ReturnType<typeof createAdapter> | null = null;
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  public mode: 'redis' | 'memory-fallback' = 'memory-fallback';

  constructor(appOrHttpServer: INestApplicationContext) {
    super(appOrHttpServer);
  }

  async connectToRedis(redisUrl?: string): Promise<void> {
    if (!redisUrl) {
      this.redisLogger.log('REDIS_URL not set; Socket.IO running with default in-memory adapter.');
      this.mode = 'memory-fallback';
      return;
    }

    try {
      const pubClient = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        connectTimeout: 3000,
        retryStrategy: (times) => (times > 2 ? null : Math.min(times * 200, 1000)),
      });
      const subClient = pubClient.duplicate();

      // Prevent unhandled error event crashes during fallback
      pubClient.on('error', (err) => this.redisLogger.warn(`Redis pubClient error: ${err.message}`));
      subClient.on('error', (err) => this.redisLogger.warn(`Redis subClient error: ${err.message}`));

      await Promise.all([pubClient.connect(), subClient.connect()]);
      this.pubClient = pubClient;
      this.subClient = subClient;
      this.adapterConstructor = createAdapter(pubClient, subClient);
      this.mode = 'redis';
      this.redisLogger.log(`Socket.IO Redis adapter connected (${redisUrl})`);
    } catch (err) {
      this.redisLogger.warn(
        `Unable to connect Socket.IO Redis adapter (${(err as Error).message}); falling back to in-memory adapter.`,
      );
      await this.disconnect();
      this.mode = 'memory-fallback';
    }
  }

  createIOServer(port: number, options?: ServerOptions): any {
    const server = super.createIOServer(port, options);
    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
    }
    return server;
  }

  async disconnect(): Promise<void> {
    await Promise.allSettled([this.pubClient?.quit(), this.subClient?.quit()]);
    this.pubClient = null;
    this.subClient = null;
    this.adapterConstructor = null;
  }
}

import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { MetricsService } from './metrics.service';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metricsService: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const url: string = request.originalUrl ?? request.url ?? '';

    if (url.includes('/metrics')) {
      return next.handle();
    }

    const start = process.hrtime.bigint();
    const route = request.route?.path ?? url.split('?')[0] ?? 'unknown';
    const method = request.method ?? 'GET';

    return next.handle().pipe(
      tap({
        next: () => this.record(method, route, response.statusCode || 200, start),
        error: (err) => this.record(method, route, err?.status || 500, start),
      }),
    );
  }

  private record(method: string, route: string, statusCode: number, start: bigint) {
    const durationSec = Number(process.hrtime.bigint() - start) / 1e9;
    const labels = {
      method,
      route,
      status_code: String(statusCode),
    };
    this.metricsService.httpRequestsTotal.inc(labels);
    this.metricsService.httpRequestDurationSeconds.observe(labels, durationSec);
  }
}

import { Injectable } from '@nestjs/common';
import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from 'prom-client';

@Injectable()
export class MetricsService {
  private readonly registry: Registry;
  public readonly httpRequestsTotal: Counter<string>;
  public readonly httpRequestDurationSeconds: Histogram<string>;
  public readonly activeWebsocketConnections: Gauge<string>;
  public readonly aiRequestsTotal: Counter<string>;
  public readonly integrationEventsTotal: Counter<string>;

  constructor() {
    this.registry = new Registry();
    this.registry.setDefaultLabels({ service: 'ai-operating-system-api' });
    collectDefaultMetrics({ register: this.registry });

    this.httpRequestsTotal = new Counter({
      name: 'aios_http_requests_total',
      help: 'Total number of HTTP requests handled by the API',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });

    this.httpRequestDurationSeconds = new Histogram({
      name: 'aios_http_request_duration_seconds',
      help: 'HTTP request latency in seconds',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
      registers: [this.registry],
    });

    this.activeWebsocketConnections = new Gauge({
      name: 'aios_websocket_connections_active',
      help: 'Number of active authenticated Socket.IO connections',
      registers: [this.registry],
    });

    this.aiRequestsTotal = new Counter({
      name: 'aios_ai_requests_total',
      help: 'Total AI Planner and Assistant requests',
      labelNames: ['feature', 'mode', 'outcome'],
      registers: [this.registry],
    });

    this.integrationEventsTotal = new Counter({
      name: 'aios_integration_events_total',
      help: 'Total external integration events (GitHub, Calendar, Email)',
      labelNames: ['provider', 'action', 'outcome'],
      registers: [this.registry],
    });
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  getContentType(): string {
    return this.registry.contentType;
  }
}

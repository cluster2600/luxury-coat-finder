/// <reference types="@cloudflare/workers-types" />
import { DurableObject } from 'cloudflare:workers';

const PORT = 8080;
/** The container sleeps after this long without requests (billing stops). */
const INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000;
/** Loading the model takes a while on half a vCPU. */
const STARTUP_ATTEMPTS = 180;

/**
 * Owns the Marqo FashionSigLIP container (containers/fashion-model). Started
 * on the first request, kept warm while used, asleep after 5 idle minutes.
 * One instance (idFromName('default')): the workload is a trickle of photos.
 */
export class FashionModel extends DurableObject {
  private starting: Promise<void> | undefined;
  private monitoring: Promise<void> | undefined;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    const container = ctx.container;
    if (container?.running) {
      void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS));
      this.observeExit();
    }
  }

  async fetch(request: Request): Promise<Response> {
    this.starting ??= this.startAndWaitForModel().finally(() => {
      this.starting = undefined;
    });
    await this.starting;

    const url = new URL(request.url);
    url.protocol = 'http:';
    url.host = 'container';
    const forwarded = new Request(url, request);
    forwarded.headers.delete('host');
    return this.ctx.container!.getTcpPort(PORT).fetch(forwarded) as unknown as Response;
  }

  private async startAndWaitForModel(): Promise<void> {
    const container = this.ctx.container!;
    if (!container.running) {
      container.start({
        image: container.images.base,
        instance: 'standard-1',
        enableInternet: false,
        env: { TORCH_THREADS: '1' },
      });
    }
    this.observeExit();
    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);

    // `running` only means startup was requested; wait until the model is loaded.
    const port = container.getTcpPort(PORT);
    for (let attempt = 0; attempt < STARTUP_ATTEMPTS; attempt++) {
      try {
        const response = await port.fetch('http://container/health');
        if (response.ok) return;
        if (response.status === 500) throw new Error(`Model failed to load: ${await response.text()}`);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('Model failed')) throw error;
        // server not listening yet
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    throw new Error('Fashion model did not become ready in time');
  }

  private observeExit(): void {
    if (this.monitoring) return;
    this.monitoring = this.ctx.container!.monitor()
      .then(() => console.log('Fashion model container exited'))
      .catch(error => console.error('Fashion model container failed:', error))
      .finally(() => {
        this.monitoring = undefined;
      });
    this.ctx.waitUntil(this.monitoring);
  }
}

interface Env {
  FASHION_MODEL: DurableObjectNamespace<FashionModel>;
}

/**
 * No public URL (workers_dev = false): only the luxury-coat-finder Worker
 * reaches this through its FASHION_MODEL service binding.
 */
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return env.FASHION_MODEL.get(env.FASHION_MODEL.idFromName('default')).fetch(request);
  },
} satisfies ExportedHandler<Env>;

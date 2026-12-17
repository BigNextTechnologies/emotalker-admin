import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { env } from './config/env';
import { createQueryClient } from './lib/queryClient';
import './index.css';

async function start() {
  // Fake API for local development only. `env.useMocks` is false in production builds,
  // so the mock module is never bundled into dist.
  if (import.meta.env.DEV && env.useMocks) {
    const { worker } = await import('./mocks/browser');
    await worker.start({ onUnhandledRequest: 'bypass', quiet: true });
  }
  const queryClient = createQueryClient();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App queryClient={queryClient} />
    </StrictMode>,
  );
}

void start();

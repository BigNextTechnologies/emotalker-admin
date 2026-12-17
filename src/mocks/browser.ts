import { setupWorker } from 'msw/browser';
import { createMockDb } from './db';
import { createHandlers } from './handlers';

export const db = createMockDb();
export const worker = setupWorker(...createHandlers(db));

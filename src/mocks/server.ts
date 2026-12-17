import { setupServer } from 'msw/node';
import { createMockDb, type MockDb } from './db';
import { createHandlers } from './handlers';

export let db: MockDb = createMockDb();
export const server = setupServer(...createHandlers(db));

/** Fresh data and handlers for each test. */
export function resetMockServer() {
  db = createMockDb();
  server.resetHandlers(...createHandlers(db));
}

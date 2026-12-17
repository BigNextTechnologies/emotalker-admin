/** Cross-tab messages. Carries no tokens or personal data. */
export type TabMessage = { type: 'logout' } | { type: 'activity'; at: number };

const NAME = 'emotalker-admin-session';

export function createTabChannel(onMessage: (m: TabMessage) => void): { post: (m: TabMessage) => void; close: () => void } {
  if (typeof BroadcastChannel === 'undefined') {
    return { post: () => undefined, close: () => undefined };
  }
  const channel = new BroadcastChannel(NAME);
  channel.onmessage = (event: MessageEvent<TabMessage>) => {
    if (event.data && typeof event.data === 'object' && 'type' in event.data) onMessage(event.data);
  };
  return { post: (m) => channel.postMessage(m), close: () => channel.close() };
}

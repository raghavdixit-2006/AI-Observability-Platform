export interface Cursor {
  timestamp: string; // ISO8601
  id: string; // uuid
}

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeCursor(value: string): Cursor {
  try {
    const json = Buffer.from(value, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== 'object') throw new Error('invalid');
    const obj = parsed as Record<string, unknown>;
    const timestamp = obj.timestamp;
    const id = obj.id;
    if (typeof timestamp !== 'string' || Number.isNaN(Date.parse(timestamp))) {
      throw new Error('invalid timestamp');
    }
    if (
      typeof id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      throw new Error('invalid id');
    }
    return { timestamp, id };
  } catch {
    throw new Error('invalid cursor');
  }
}

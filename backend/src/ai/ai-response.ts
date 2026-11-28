export interface UnknownObject {
  [key: string]: unknown;
}

export function parseJson(text: string): unknown {
  return JSON.parse(text) as unknown;
}

export function isUnknownObject(value: unknown): value is UnknownObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

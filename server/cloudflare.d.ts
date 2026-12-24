/** The few Cloudflare types this project uses. */
interface D1Result<T = any> { results: T[]; meta: { changes: number } }
interface D1Statement {
  bind(...values: any[]): D1Statement;
  all<T = any>(): Promise<D1Result<T>>;
  first<T = any>(): Promise<T | null>;
  run(): Promise<D1Result>;
}
interface D1Database { prepare(sql: string): D1Statement; batch(statements: D1Statement[]): Promise<D1Result[]> }
interface RateLimit { limit(options: { key: string }): Promise<{ success: boolean }> }

declare module 'cloudflare:workers' {
  export const env: { DB: D1Database; LOGIN_LIMIT: RateLimit; FORM_LIMIT: RateLimit };
}
declare module 'cloudflare:node' {
  export function httpServerHandler(server: import('http').Server): { fetch(request: Request, env: any, ctx: any): Promise<Response> };
}

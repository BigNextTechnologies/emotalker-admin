import type { components, paths } from './schema';

/** Response and request models straight from the backend's OpenAPI spec. */
export type Schemas = components['schemas'];

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

/** Query parameters of an endpoint, as the spec defines them. */
export type QueryOf<P extends keyof paths, M extends Method> = paths[P] extends Record<M, infer Op>
  ? Op extends { parameters: { query?: infer Q } }
    ? NonNullable<Q>
    : never
  : never;

/** JSON request body of an endpoint, as the spec defines it. */
export type BodyOf<P extends keyof paths, M extends Method> = paths[P] extends Record<M, infer Op>
  ? Op extends { requestBody: { content: { 'application/json': infer B } } }
    ? B
    : Op extends { requestBody?: { content: { 'application/json': infer B } } }
      ? B
      : never
  : never;

export type UserStatus = Schemas['AdminAppUserListItem']['status'];
export type ReportStatus = Schemas['ReportStatus'];
export type ReportReason = Schemas['ReportReason'];
export type ModerationAction = Schemas['ModerationAction'];

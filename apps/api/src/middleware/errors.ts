import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z, type ZodType } from "zod";

export class ApiError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = "Resource") => new ApiError(404, "not_found", `${what} not found`);
export const forbidden = () => new ApiError(403, "forbidden", "You do not have access to this resource");
export const badRequest = (message: string, details?: unknown) => new ApiError(400, "bad_request", message, details);

export function errorHandler(err: Error, c: Context) {
  if (err instanceof ApiError) return c.json({ error: { code: err.code, message: err.message, details: err.details } }, err.status);
  if (err instanceof z.ZodError)
    return c.json({ error: { code: "validation_error", message: "Some fields are invalid", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) } }, 400);
  if (err instanceof HTTPException) return c.json({ error: { code: "http_error", message: err.message } }, err.status);
  const msg = err.message ?? "";
  if (/UNIQUE constraint failed/i.test(msg)) return c.json({ error: { code: "conflict", message: "This record already exists" } }, 409);
  if (/immutable/i.test(msg)) return c.json({ error: { code: "immutable", message: "Forecast snapshots cannot be changed" } }, 409);
  console.error("Unhandled error", err);
  return c.json({ error: { code: "internal_error", message: "Something went wrong. Please try again." } }, 500);
}

/** Parse and validate a JSON body with a shared Zod schema. */
export async function body<T extends ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let json: unknown;
  try {
    json = await c.req.json();
  } catch {
    throw badRequest("Request body must be valid JSON");
  }
  return schema.parse(json);
}

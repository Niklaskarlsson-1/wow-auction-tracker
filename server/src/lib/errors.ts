import type { ErrorRequestHandler } from 'express';
import { fieldErrors, type ApiErrorBody } from '@ah/shared';
import { z } from 'zod';

/** An error that should reach the user with a given HTTP status and a readable message. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields?: Record<string, string>
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, fields?: Record<string, string>) => new HttpError(400, msg, fields);
export const unauthorized = (msg = 'Please sign in.') => new HttpError(401, msg);
export const forbidden = (msg = 'You do not have access to this.') => new HttpError(403, msg);
export const notFound = (msg = 'Not found.') => new HttpError(404, msg);
export const conflict = (msg: string) => new HttpError(409, msg);

/** Validates input against a zod schema and responds 400 with per-field errors if it doesn't match. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw badRequest('Please check your input.', fieldErrors(result.error));
  return result.data;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    const body: ApiErrorBody = { error: err.message };
    if (err.fields) body.fields = err.fields;
    res.status(err.status).json(body);
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON.' } satisfies ApiErrorBody);
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' } satisfies ApiErrorBody);
};

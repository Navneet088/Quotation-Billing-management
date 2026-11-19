import { NextFunction, Request, Response } from 'express';
import { AnyZodObject, ZodTypeAny } from 'zod';

export const validateBody =
  (schema: ZodTypeAny) => (req: Request, _res: Response, next: NextFunction) => {
    req.body = schema.parse(req.body);
    next();
  };

export const validateQuery =
  (schema: AnyZodObject) => (req: Request, _res: Response, next: NextFunction) => {
    (req as Request & { parsedQuery: unknown }).parsedQuery = schema.parse(req.query);
    next();
  };

export const validateParams =
  (schema: AnyZodObject) => (req: Request, _res: Response, next: NextFunction) => {
    schema.parse(req.params);
    next();
  };

/** Reads the query previously parsed by validateQuery. */
export function getQuery<T>(req: Request): T {
  return (req as Request & { parsedQuery: T }).parsedQuery;
}

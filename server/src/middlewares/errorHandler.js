import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { ApiError } from '../common/errors/apiError.js';
import { env } from '../config/env.js';

export const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let errors = err.errors || [];

  if (err instanceof ZodError) {
    statusCode = 400;
    errors = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    const details = errors.map((e) => e.message).join('; ');
    message = details ? `Input validation failed: ${details}` : 'Input validation failed';
  } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    statusCode = 409;
    const target = err.meta?.target ? (Array.isArray(err.meta.target) ? err.meta.target.join(', ') : err.meta.target) : 'field';
    message = `A record with these unique values (${target}) already exists`;
  } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
    statusCode = 404;
    message = 'Requested record was not found in the database';
  }

  return res.status(statusCode).json({
    success: false,
    statusCode,
    message,
    errors: errors.length > 0 ? errors : undefined,
    stack: env.NODE_ENV === 'development' ? err.stack : undefined,
  });
};
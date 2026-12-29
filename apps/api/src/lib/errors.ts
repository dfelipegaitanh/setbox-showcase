export type ErrorDetails = Record<string, unknown>;
export type AppErrorStatusCode = 400 | 401 | 403 | 404 | 409 | 500;

export class AppError extends Error {
  public readonly statusCode: AppErrorStatusCode;
  public readonly code: string;
  public readonly details?: ErrorDetails;

  constructor(
    message: string,
    options: {
      statusCode?: AppErrorStatusCode;
      code?: string;
      details?: ErrorDetails;
    } = {},
  ) {
    super(message);
    this.name = new.target.name;
    this.statusCode = options.statusCode ?? 500;
    this.code = options.code ?? "internal_error";
    this.details = options.details;
  }
}

export class ValidationError extends AppError {
  constructor(message = "Invalid request data.", details?: ErrorDetails) {
    super(message, { statusCode: 400, code: "validation_error", details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required.", details?: ErrorDetails) {
    super(message, { statusCode: 401, code: "unauthorized", details });
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = "You do not have permission to perform this action.",
    details?: ErrorDetails,
  ) {
    super(message, { statusCode: 403, code: "forbidden", details });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found.", details?: ErrorDetails) {
    super(message, { statusCode: 404, code: "not_found", details });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict.", details?: ErrorDetails) {
    super(message, { statusCode: 409, code: "conflict", details });
  }
}

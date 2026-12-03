export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    /** Extra machine-readable data for the client (e.g. the latest version on a conflict). */
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = (what = "Document") => new AppError(404, "not_found", `${what} not found`);
export const forbidden = (message = "You don't have permission to do that") =>
  new AppError(403, "forbidden", message);
export const badRequest = (message: string) => new AppError(400, "bad_request", message);
export const unauthorized = () => new AppError(401, "unauthorized", "Please sign in");
export const conflict = (message: string, details: Record<string, unknown>) =>
  new AppError(409, "conflict", message, details);

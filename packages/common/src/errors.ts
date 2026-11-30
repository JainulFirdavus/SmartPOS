export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: unknown) {
    super(message)
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, message, 'bad_request', details)
export const unauthorized = (message = 'Please sign in again') => new HttpError(401, message, 'unauthorized')
export const forbidden = (message = 'You do not have access to this') => new HttpError(403, message, 'forbidden')
export const notFound = (message = 'Not found') => new HttpError(404, message, 'not_found')
export const conflict = (message: string) => new HttpError(409, message, 'conflict')
/** The merchant's plan does not include this feature. The UI shows an upgrade prompt for code "plan_required". */
export const planRequired = (feature: string, message?: string) => new HttpError(402, message ?? 'Your plan does not include this feature. Upgrade to use it.', 'plan_required', { feature })

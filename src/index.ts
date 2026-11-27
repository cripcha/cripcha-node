/**
 * Cripcha · server side check of the tokens of the widget (POST <api>/siteverify).
 * Fails closed: only {"success": true} accepts the form; an unreachable API or an unexpected answer refuses it, without
 * throwing. No dependency (the fetch of Node 18+).
 *
 *   import { verify, TOKEN_FIELD } from '@cripcha/node';
 *   const result = await verify(req.body[TOKEN_FIELD], { secret: process.env.CRIPCHA_SECRET! });
 *   if (!result.success) { … refuse the form … }
 */

export const TOKEN_FIELD = 'cripcha-response';
export const DEFAULT_API_URL = 'https://cripcha.crispy-medias.fr/api/v1';

export interface VerifyOptions {
  /** server secret of the site (cs_…), never sent to the browser */
  secret: string;
  apiUrl?: string;
  /** milliseconds, 5000 by default */
  timeout?: number;
  /** another fetch (tests, proxies) */
  fetch?: typeof fetch;
}

export interface Result {
  success: boolean;
  errorCodes: string[];
  challengeTs: string | null;
  siteKey: string | null;
}

const failure = (code: string): Result => ({ success: false, errorCodes: [code], challengeTs: null, siteKey: null });

export async function verify(token: unknown, options: VerifyOptions): Promise<Result> {
  // no secret configured: every form refused, without calling the API
  if (typeof options.secret !== 'string' || options.secret.trim() === '') {
    return failure('missing-input-secret');
  }
  const value = typeof token === 'string' ? token.trim() : '';
  if (value === '') {
    return failure('missing-input-response');
  }
  const doFetch = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await doFetch((options.apiUrl ?? DEFAULT_API_URL).replace(/\/+$/, '') + '/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ secret: options.secret, response: value }).toString(),
      signal: AbortSignal.timeout(options.timeout ?? 5000),
    });
  } catch {
    return failure('network-error');
  }
  if (response.status !== 200) {
    return failure('bad-response');
  }
  let data: unknown;
  try {
    data = JSON.parse(await response.text());
  } catch {
    return failure('bad-response');
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return failure('bad-response');
  }
  const answer = data as Record<string, unknown>;
  const errors = Array.isArray(answer['error-codes']) ? answer['error-codes'].filter((code): code is string => typeof code === 'string') : [];
  if (answer.success !== true) {
    return { success: false, errorCodes: errors, challengeTs: null, siteKey: null };
  }
  return {
    success: true,
    errorCodes: [],
    challengeTs: typeof answer.challenge_ts === 'string' ? answer.challenge_ts : null,
    siteKey: typeof answer.sitekey === 'string' ? answer.sitekey : null,
  };
}

/** what the middlewares need from a request: its parsed body */
interface RequestWithBody {
  body?: Record<string, unknown>;
  cripcha?: Result;
}

interface ResponseLike {
  status(code: number): ResponseLike;
  json(body: unknown): unknown;
}

/**
 * Express (or Connect) middleware, after the body parser of the form: refuses the request with 403 when the token is
 * not valid, otherwise sets req.cripcha and goes on.
 *
 *   app.post('/contact', express.urlencoded({ extended: false }), requireCripcha({ secret }), handler);
 */
export function requireCripcha(options: VerifyOptions & { onFailure?: (req: RequestWithBody, res: ResponseLike, result: Result) => unknown }) {
  return async (req: RequestWithBody, res: ResponseLike, next: (error?: unknown) => void): Promise<void> => {
    try {
      const result = await verify(req.body?.[TOKEN_FIELD], options);
      req.cripcha = result;
      if (result.success) {
        next();
        return;
      }
      if (options.onFailure) {
        options.onFailure(req, res, result);
        return;
      }
      res.status(403).json({ error: 'cripcha', errorCodes: result.errorCodes });
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Next.js (server actions, route handlers) and any FormData: the token of the form, checked
 *
 *   'use server';
 *   const result = await verifyFormData(formData, { secret: process.env.CRIPCHA_SECRET! });
 */
export function verifyFormData(formData: FormData, options: VerifyOptions): Promise<Result> {
  return verify(formData.get(TOKEN_FIELD), options);
}

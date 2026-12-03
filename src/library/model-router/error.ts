/** Safe errors shared by the Router and its provider adapters. */
export class ModelRouterError extends Error {
  constructor(
    readonly code: 'unsupported-capability' | 'invalid-model' | 'missing-credential' | 'timeout' | 'output-limit' | 'provider-error',
    message: string,
    /** The HTTP status the provider refused the request with, when it answered with one: 401 is a key it did not accept. */
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ModelRouterError';
  }
}

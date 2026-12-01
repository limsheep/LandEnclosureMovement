/** API 稳定错误。响应体固定为 { error: { code, message } }。 */
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function badRequest(message, code = 'INVALID_ARGUMENT') {
  return new ApiError(400, code, message);
}

export function unauthorized(message = '登录状态已失效') {
  return new ApiError(401, 'UNAUTHORIZED', message);
}

export function forbidden(message = '无权访问该资源') {
  return new ApiError(403, 'FORBIDDEN', message);
}

export function notFound(message = '资源不存在') {
  return new ApiError(404, 'NOT_FOUND', message);
}

export function conflict(code, message) {
  return new ApiError(409, code, message);
}

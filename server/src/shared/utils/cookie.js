import { env } from '../../config/env.js';

const ACCESS_MAX_AGE = 15 * 60 * 1000; // 15 minutes
const REFRESH_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days

const BASE_OPTION = {
  httpOnly: true,
  // SameSite=None is only accepted by browsers together with Secure.
  secure: env.isProduction || env.cookieSameSite === 'none',
  sameSite: env.cookieSameSite,
};

const ACCESS_PATH = '/';
// Scoped so the browser only attaches the long-lived token to the refresh call.
const REFRESH_PATH = '/api/auth/refresh';

export function setAccessTokenCookie(res, token) {
  res.cookie('accessToken', token, {
    ...BASE_OPTION,
    path: ACCESS_PATH,
    maxAge: ACCESS_MAX_AGE,
  });
}

export function setRefreshTokenCookie(res, token) {
  res.cookie('refreshToken', token, {
    ...BASE_OPTION,
    path: REFRESH_PATH,
    maxAge: REFRESH_MAX_AGE,
  });
}

export function clearAuthCookies(res) {
  res.clearCookie('accessToken', { ...BASE_OPTION, path: ACCESS_PATH });
  res.clearCookie('refreshToken', { ...BASE_OPTION, path: REFRESH_PATH });
}

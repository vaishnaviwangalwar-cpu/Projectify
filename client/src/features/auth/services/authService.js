import { apiClient } from '../../../core/api/client.js';
import { ENDPOINTS } from '../../../core/api/endpoints.js';

export const authService = {
  signup: async (data) => {
    const res = await apiClient.post(ENDPOINTS.auth.signup, data);
    return res.data.data.user;
  },

  login: async (data) => {
    const res = await apiClient.post(ENDPOINTS.auth.login, data);
    return res.data.data.user;
  },

  // The 15-minute access cookie may have expired while the 7-day refresh cookie
  // is still valid (e.g. the tab was closed for an hour). Try to refresh once
  // before concluding the visitor is signed out.
  getMe: async () => {
    try {
      const res = await apiClient.get(ENDPOINTS.auth.me);
      return res.data.data.user;
    } catch (error) {
      if (error.response?.status !== 401) throw error;
      await apiClient.post(ENDPOINTS.auth.refresh); // throws -> signed out
      const res = await apiClient.get(ENDPOINTS.auth.me);
      return res.data.data.user;
    }
  },

  logout: async () => {
    await apiClient.post(ENDPOINTS.auth.logout);
  },

  forgotPassword: async (data) => {
    const res = await apiClient.post(ENDPOINTS.auth.forgotPassword, data);
    return res.data;
  },

  resetPassword: async (data) => {
    const res = await apiClient.post(ENDPOINTS.auth.resetPassword, data);
    return res.data;
  },

  googleLogin: () => {
    const base = import.meta.env.VITE_API_URL ?? 'http://localhost:5000';
    window.location.href = `${base}/api/auth/google`;
  },
};

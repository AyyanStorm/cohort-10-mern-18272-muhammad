import authService from '../services/authService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  REFRESH_COOKIE,
  clearAuthCookies,
  setAuthCookies,
} from '../utils/authCookie.js';

function sendSession(res, data, status = 200) {
  const { refreshToken, ...safeData } = data || {};
  if (safeData.token && refreshToken) {
    setAuthCookies(res, safeData.token, refreshToken);
  }
  res.status(status).json({ success: true, data: safeData });
}

export const authController = {
  signup: asyncHandler(async (req, res) => {
    const data = await authService.signup(req.body);
    sendSession(res, data, 201);
  }),

  login: asyncHandler(async (req, res) => {
    const data = await authService.login(req.body);
    sendSession(res, data);
  }),

  verifyTwoFactorLogin: asyncHandler(async (req, res) => {
    const data = await authService.verifyTwoFactorLogin(req.body);
    sendSession(res, data);
  }),

  refresh: asyncHandler(async (req, res) => {
    const data = await authService.refresh({ refreshToken: req.cookies?.[REFRESH_COOKIE] });
    sendSession(res, data);
  }),

  twoFactorStatus: asyncHandler(async (req, res) => {
    const data = await authService.getTwoFactorStatus(req.user.id);
    res.json({ success: true, data });
  }),

  setupTwoFactor: asyncHandler(async (req, res) => {
    const data = await authService.setupTwoFactor(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  enableTwoFactor: asyncHandler(async (req, res) => {
    const data = await authService.enableTwoFactor(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  disableTwoFactor: asyncHandler(async (req, res) => {
    const data = await authService.disableTwoFactor(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  regenerateBackupCodes: asyncHandler(async (req, res) => {
    const data = await authService.regenerateBackupCodes(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  supabaseLogin: asyncHandler(async (req, res) => {
    const data = await authService.loginWithSupabase(req.body);
    sendSession(res, data);
  }),

  verifyEmail: asyncHandler(async (req, res) => {
    const data = await authService.verifyEmail(req.body);
    res.json({ success: true, data });
  }),

  resendVerification: asyncHandler(async (req, res) => {
    const data = await authService.resendVerification(req.body);
    res.json({ success: true, data });
  }),

  // Always 200 with the same body, so the response cannot be used to discover
  // which addresses have accounts.
  forgotPassword: asyncHandler(async (req, res) => {
    const data = await authService.forgotPassword(req.body);
    res.json({ success: true, data });
  }),

  resetPassword: asyncHandler(async (req, res) => {
    const data = await authService.resetPassword(req.body);
    // Any cookie the browser still holds belongs to the old password.
    clearAuthCookies(res);
    res.json({ success: true, data });
  }),

  logout: asyncHandler(async (req, res) => {
    // Drop the cookies first: even if revocation throws, the browser stops
    // sending them and the client is told the session ended.
    clearAuthCookies(res);
    await authService.logout({
      jti: req.user.jti,
      sid: req.user.sid,
      userId: req.user.id,
      exp: req.user.exp,
    });
    res.json({ success: true, data: { message: 'Logged out' } });
  }),
};

export default authController;

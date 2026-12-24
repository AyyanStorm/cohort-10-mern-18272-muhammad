import authService from '../services/authService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { clearAuthCookie, setAuthCookie } from '../utils/authCookie.js';

export const authController = {
  signup: asyncHandler(async (req, res) => {
    const data = await authService.signup(req.body);
    setAuthCookie(res, data.token);
    res.status(201).json({ success: true, data });
  }),

  login: asyncHandler(async (req, res) => {
    const data = await authService.login(req.body);
    if (data.token) setAuthCookie(res, data.token);
    res.json({ success: true, data });
  }),

  verifyTwoFactorLogin: asyncHandler(async (req, res) => {
    const data = await authService.verifyTwoFactorLogin(req.body);
    setAuthCookie(res, data.token);
    res.json({ success: true, data });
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
    setAuthCookie(res, data.token);
    res.json({ success: true, data });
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
    clearAuthCookie(res);
    res.json({ success: true, data });
  }),

  logout: asyncHandler(async (req, res) => {
    // Drop the cookie first: even if revocation throws, the browser stops
    // sending it and the client is told the session ended.
    clearAuthCookie(res);
    await authService.logout({ jti: req.user.jti, userId: req.user.id, exp: req.user.exp });
    res.json({ success: true, data: { message: 'Logged out' } });
  }),
};

export default authController;

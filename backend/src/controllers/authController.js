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
    setAuthCookie(res, data.token);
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

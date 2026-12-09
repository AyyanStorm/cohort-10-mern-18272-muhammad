import authService from '../services/authService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const authController = {
  signup: asyncHandler(async (req, res) => {
    const data = await authService.signup(req.body);
    res.status(201).json({ success: true, data });
  }),

  login: asyncHandler(async (req, res) => {
    const data = await authService.login(req.body);
    res.json({ success: true, data });
  }),

  logout: asyncHandler(async (req, res) => {
    await authService.logout({ jti: req.user.jti, userId: req.user.id, exp: req.user.exp });
    res.json({ success: true, data: { message: 'Logged out' } });
  }),
};

export default authController;

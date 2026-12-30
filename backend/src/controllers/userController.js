import supportAccessService from '../services/supportAccessService.js';
import userService from '../services/userService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { setAuthCookies } from '../utils/authCookie.js';

export const userController = {
  me: asyncHandler(async (req, res) => {
    const user = await userService.getProfile(req.user.id);
    res.json({ success: true, data: { user } });
  }),

  accessLog: asyncHandler(async (req, res) => {
    res.json({ success: true, data: { entries: await supportAccessService.ownAccessLog(req.user.id) } });
  }),

  updateMe: asyncHandler(async (req, res) => {
    const data = await userService.updateProfile(req.user.id, req.body, {
      jti: req.user.jti,
      sid: req.user.sid,
      exp: req.user.exp,
    });
    // An email/password change rotates the session: the browser gets the new
    // cookies here, API clients read data.token.
    const { refreshToken, ...safeData } = data;
    if (safeData.token && refreshToken) {
      setAuthCookies(res, safeData.token, refreshToken);
    }
    res.json({ success: true, data: safeData });
  }),
};

export default userController;

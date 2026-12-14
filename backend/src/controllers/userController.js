import userService from '../services/userService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { setAuthCookie } from '../utils/authCookie.js';

export const userController = {
  me: asyncHandler(async (req, res) => {
    const user = await userService.getProfile(req.user.id);
    res.json({ success: true, data: { user } });
  }),

  updateMe: asyncHandler(async (req, res) => {
    const data = await userService.updateProfile(req.user.id, req.body, {
      jti: req.user.jti,
      exp: req.user.exp,
    });
    // An email/password change rotates the session: the browser gets the new
    // cookie here, API clients read data.token.
    if (data.token) {
      setAuthCookie(res, data.token);
    }
    res.json({ success: true, data });
  }),
};

export default userController;

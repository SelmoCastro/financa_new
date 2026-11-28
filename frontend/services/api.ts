import { createSessionApi } from './sessionApi';

export default createSessionApi({
  authPath: '/auth',
  loginPath: '/login',
  verifyEmailPath: '/verify-email',
});

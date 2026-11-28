import { createSessionApi } from './sessionApi';

export default createSessionApi({
  authPath: '/reseller-portal/auth',
  loginPath: '/revendedor/login',
});

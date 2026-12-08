const MOBILE_LOGIN_ALIAS_DOMAIN = "login.elife.invalid";

export function mobileLoginAuthEmail(mobileNumber: string) {
  return `mobile-${mobileNumber}@${MOBILE_LOGIN_ALIAS_DOMAIN}`;
}

export function matchesIndianMobile(authPhone: string | null | undefined, mobileNumber: string) {
  return authPhone?.replace(/\D/g, "") === `91${mobileNumber}`;
}
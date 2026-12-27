const AUTH_ERROR_MESSAGES: Record<string, string> = {
  // Email and password
  "auth/invalid-credential": "Wrong email or password.",
  "auth/invalid-login-credentials": "Wrong email or password.",
  "auth/wrong-password": "Wrong email or password.",
  "auth/user-not-found": "Wrong email or password.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/missing-email": "Enter your email address.",
  "auth/missing-password": "Enter your password.",
  "auth/email-already-in-use": "An account with this email already exists. Sign in instead.",
  "auth/weak-password": "Choose a stronger password (at least 6 characters).",
  "auth/too-many-requests": "Too many tries. Wait a minute and try again.",
  "auth/quota-exceeded": "Too many tries. Wait a minute and try again.",
  "auth/user-disabled": "This account has been disabled. Contact support.",
  "auth/requires-recent-login": "Please sign in again, then retry.",

  // Connection and browser
  "auth/network-request-failed": "Connection problem. Check your internet and try again.",
  "auth/timeout": "Sign-in took too long. Check your connection and try again.",
  "auth/web-storage-unsupported": "Your browser is blocking the storage this site needs to keep you signed in. Allow cookies for this site, or try another browser.",
  "auth/internal-error": "Something went wrong at the sign-in provider. Try again in a moment.",

  // Google popup
  "auth/popup-blocked": "Your browser blocked the sign-in window. Allow pop-ups and try again.",
  "auth/popup-closed-by-user": "The sign-in window was closed before finishing.",
  "auth/cancelled-popup-request": "The sign-in window was closed before finishing.",
  "auth/operation-not-supported-in-this-environment": "This browser can't open the Google sign-in window. Try a different browser, or use email and password.",
  "auth/account-exists-with-different-credential": "This email is registered with a different sign-in method.",
  "auth/credential-already-in-use": "That Google account is already used by another Gapl account.",

  // Sign-in set-up problems: only the site owner can fix these, so say so plainly.
  "auth/unauthorized-domain": "Google sign-in isn't allowed on this site address yet. The site owner has to authorise it. Until then, use email and password.",
  "auth/operation-not-allowed": "Google sign-in isn't switched on for this site. The site owner has to enable it. Until then, use email and password.",
  "auth/invalid-api-key": "Sign-in is set up incorrectly on this site. The site owner has to fix it. Until then, use email and password.",
  "auth/api-key-not-valid": "Sign-in is set up incorrectly on this site. The site owner has to fix it. Until then, use email and password.",
  "auth/configuration-not-found": "Sign-in is set up incorrectly on this site. The site owner has to fix it. Until then, use email and password.",
  "auth/app-not-authorized": "This site isn't authorised to use sign-in. The site owner has to fix it. Until then, use email and password.",
  "auth/unauthorized-continue-uri": "Sign-in is set up incorrectly on this site. The site owner has to fix it. Until then, use email and password.",
  "auth/invalid-oauth-client-id": "Sign-in is set up incorrectly on this site. The site owner has to fix it. Until then, use email and password.",

  "permission-denied": "Couldn't finish setting up your account. Please try again.",
};

/** Turns a Firebase error into text a user can act on; never shows raw SDK messages. */
export function authErrorMessage(err: unknown, fallback: string): string {
  const code = (err as { code?: unknown })?.code;
  if (typeof code === "string" && AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code];
  const message = (err as { message?: unknown })?.message;
  // Messages from our own API routes are already written for users; SDK messages are not.
  if (typeof message === "string" && message && !/firebase|auth\/|permission/i.test(message)) return message;
  return fallback;
}

/** Only same-site paths are honoured as post-login destinations. */
export function safeNextPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

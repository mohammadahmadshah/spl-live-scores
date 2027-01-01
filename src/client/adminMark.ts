/**
 * Remembers that this browser is signed in as admin, only to show the way back. The sign-in itself
 * is a cookie that pages cannot read, and the server checks it.
 */
const KEY = 'admin';

export function markAdmin(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // Private browsing. The link is not shown.
  }
}

export function isMarkedAdmin() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

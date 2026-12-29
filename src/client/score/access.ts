const KEY = 'scorer-link';

/** The private key, from the link that was opened or from an earlier visit. */
export function readToken(): string | undefined {
  const fromLink = /^#([0-9a-f]{64})$/.exec(window.location.hash)?.[1];
  if (fromLink) {
    saveToken(fromLink);
    // Keeps it out of screenshots and out of a copied address.
    window.history.replaceState(null, '', window.location.pathname);
    return fromLink;
  }
  try {
    return localStorage.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveToken(token: string | null) {
  try {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
  } catch {
    // Private browsing. The link still works for as long as the page is open.
  }
}

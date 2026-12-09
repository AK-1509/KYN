/**
 * Catalog verification helpers (P1 automated catalog verification). Checks that official
 * program/source URLs still respond, using HEAD then GET with strict timeouts. Respects
 * robots/anti-bot responses by recording them, never bypassing them.
 */
export interface UrlCheck {
  url: string;
  ok: boolean;
  status: number | null;
  finalUrl: string | null;
  note: string | null;
  checkedAt: string;
}

export async function checkUrl(url: string, fetchImpl: typeof fetch = fetch, timeoutMs = 10000): Promise<UrlCheck> {
  const checkedAt = new Date().toISOString();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let res = await fetchImpl(url, { method: "HEAD", redirect: "follow", signal: ctrl.signal, headers: { "user-agent": "KYN-catalog-verifier/1.0 (+https://github.com)" } });
    if (res.status === 405 || res.status === 403 || res.status === 404) {
      res = await fetchImpl(url, { method: "GET", redirect: "follow", signal: ctrl.signal, headers: { "user-agent": "KYN-catalog-verifier/1.0" } });
    }
    const blocked = res.status === 403 || res.status === 429 || res.status === 503;
    return {
      url,
      ok: res.status >= 200 && res.status < 400,
      status: res.status,
      finalUrl: res.url || null,
      note: blocked ? "Site refused automated access; verify manually." : null,
      checkedAt,
    };
  } catch (e) {
    return { url, ok: false, status: null, finalUrl: null, note: (e as Error).name === "AbortError" ? "timeout" : (e as Error).message, checkedAt };
  } finally {
    clearTimeout(t);
  }
}

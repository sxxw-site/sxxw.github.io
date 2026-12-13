const countryURL = "https://ipinfo.io/json";
const countryKey = "taptrail:ipinfo:country";
const countryPattern = /^[A-Z]{2}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The browser counts all in-flight keepalive request bodies against a single quota.
let pendingKeepaliveBytes = 0;

function readStorage(area, key) {
  try {
    return globalThis[area].getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(area, key, value) {
  try {
    globalThis[area].setItem(key, value);
  } catch {
    // The current instance still works when browser storage is unavailable.
  }
}

function countryLookup(signal) {
  let cached = readStorage("sessionStorage", countryKey);
  let pending;
  let retryAfter = Number(cached) || 0;

  async function lookup() {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const response = await fetch(countryURL, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.status === 429) {
        retryAfter = Date.now() + 24 * 60 * 60 * 1000;
        writeStorage("sessionStorage", countryKey, String(retryAfter));
      }
      if (response.ok) {
        const { country } = await response.json();
        if (!signal.aborted && typeof country === "string" && countryPattern.test(country)) {
          cached = country;
          writeStorage("sessionStorage", countryKey, country);
          return country;
        }
      }
    } catch {
      // A country is optional on the event.
    } finally {
      signal.removeEventListener("abort", cancel);
      clearTimeout(timer);
    }
    retryAfter = Math.max(retryAfter, Date.now() + 60_000);
  }

  return function getCountry() {
    if (countryPattern.test(cached)) return cached;
    if (Date.now() < retryAfter) return undefined;
    pending ??= lookup().finally(() => { pending = undefined; });
    return pending;
  };
}

export function createTapTrail({ endpoint, appID, writeKey, appVersion }) {
  const base = new URL(endpoint);
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
    throw new TypeError("endpoint must be an HTTPS base URL without credentials, query or fragment");
  }
  if (!uuidPattern.test(appID) || typeof writeKey !== "string" || !writeKey) {
    throw new TypeError("appID and writeKey are required");
  }
  const collector = base.href.replace(/\/+$/, "");
  const url = collector + "/v1/events/batch";
  // Keep the original per-app storage key across SDK upgrades and write key rotations.
  const clientKey = "taptrail:client:" + collector + "/v1/apps/" + appID + "/events/batch";
  let clientID = readStorage("localStorage", clientKey);
  if (!uuidPattern.test(clientID)) {
    clientID = crypto.randomUUID();
    writeStorage("localStorage", clientKey, clientID);
  }
  const controller = new AbortController();
  const { signal } = controller;
  const getCountry = countryLookup(signal);

  function makeEvent(name, properties) {
    return {
      event_id: crypto.randomUUID(),
      client_id: clientID,
      platform: "web",
      name,
      occurred_at: new Date().toISOString(),
      app_version: appVersion,
      properties: { ...properties },
    };
  }

  function finishUsage(durationMS) {
    if (signal.aborted || durationMS < 1) return;
    // The page may already be freezing. Use a single keepalive upload and
    // never start another country lookup, retry timer or background worker.
    const cached = readStorage("sessionStorage", countryKey);
    void upload(makeEvent("usage_session", { duration_ms: durationMS }),
      countryPattern.test(cached) ? cached : undefined);
  }

  async function track(name, properties = {}) {
    if (signal.aborted || name === "usage_session") return false;
    try {
      const event = makeEvent(name, properties);
      const country = getCountry();
      if (!(country instanceof Promise)) return upload(event, country);

      // Start the keepalive request synchronously before the page is frozen.
      // The late IPinfo result still populates the cache for future events.
      let sent;
      const flush = () => { sent ??= upload(event); };
      globalThis.window?.addEventListener("pagehide", flush, { once: true });
      try {
        const code = await country;
        return sent ?? upload(event, code);
      } finally {
        globalThis.window?.removeEventListener("pagehide", flush);
      }
    } catch {
      return false;
    }
  }

  async function upload(event, country) {
    if (signal.aborted) return false;
    let reserved = 0;
    try {
      event.country_code = country;
      const body = JSON.stringify({ events: [event] });
      const bytes = new TextEncoder().encode(body).byteLength;
      if (pendingKeepaliveBytes + bytes <= 64 * 1024) {
        reserved = bytes;
        pendingKeepaliveBytes += reserved;
      }
      const response = await fetch(url, {
        method: "POST",
        keepalive: reserved > 0,
        signal,
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "origin",
        headers: { "Content-Type": "application/json", "X-TapTrail-Key": writeKey },
        body,
      });
      if (!response.ok) return false;
      const { results } = await response.json();
      return results?.length === 1 && results[0].index === 0 &&
        (results[0].status === "accepted" || results[0].status === "duplicate");
    } catch {
      return false;
    } finally {
      pendingKeepaliveBytes -= reserved;
    }
  }

  let stop;
  function startPageViews({ includePath = () => true } = {}) {
    if (signal.aborted) throw new Error("Tracking has been revoked");
    stop ??= observePages(track, includePath, finishUsage);
    return () => {
      stop?.();
      stop = undefined;
    };
  }

  function revoke() {
    controller.abort();
    stop?.();
    try {
      localStorage.removeItem(clientKey);
      sessionStorage.removeItem(countryKey);
    } catch {
      // Storage may be unavailable.
    }
  }

  return { track, startPageViews, revoke };
}

// Use broad categories. Do not send raw user agents, exact versions or screen dimensions.
function environment({ userAgent: ua, maxTouchPoints }) {
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  const tablet = ipad || /Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua));
  const device = tablet ? "tablet" : /iPhone|iPod|Mobile/.test(ua) ? "mobile"
    : /Macintosh|Windows|Linux|CrOS/.test(ua) ? "desktop" : "other";
  const os = ipad ? "iPadOS" : /iPhone|iPod/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS"
    : /Linux/.test(ua) ? "Linux" : "Other";
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /OPR\//.test(ua) ? "Opera" : /Chrome|CriOS/.test(ua) ? "Chrome"
    : /Safari/.test(ua) ? "Safari" : "Other";
  return { device, browser, os };
}

function attribution(url, referrer) {
  const fields = {};
  if (referrer) {
    try {
      const { protocol, hostname } = new URL(referrer);
      if (/^https?:$/.test(protocol) && hostname !== url.hostname && /\.[a-z][a-z0-9-]*$/i.test(hostname)) {
        fields.referrer = hostname;
      }
    } catch {
      // Ignore malformed referrers.
    }
  }
  for (const name of ["utm_source", "utm_medium", "utm_campaign"]) {
    const value = url.searchParams.get(name)?.trim();
    if (value && /^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,63}$/u.test(value) &&
      !/(?:\d[ .-]*){7}/.test(value) && !uuidPattern.test(value)) {
      fields[name] = value;
    }
  }
  return fields;
}

function observePages(track, includePath, finishUsage) {
  const { history, document, navigator } = window;
  const details = environment(navigator);
  let lastPath;
  let visibleSince;
  let stopped = false;
  let away = false;
  let restored = false;

  function finish() {
    if (visibleSince === undefined) return;
    const elapsed = Math.floor(window.performance.now() - visibleSince);
    visibleSince = undefined;
    finishUsage(Math.min(elapsed, 7 * 24 * 60 * 60 * 1000));
  }

  function view() {
    if (stopped || away) return;
    if (document.visibilityState !== "visible") {
      finish();
      return;
    }
    const url = new URL(window.location.href);
    const allowed = includePath(url.pathname);
    if (allowed) visibleSince ??= window.performance.now();
    else finish();
    if (!restored && lastPath === url.pathname) return;
    restored = false;
    const referrer = lastPath === undefined ? document.referrer : "";
    lastPath = url.pathname;
    if (!allowed) return;
    void track("page_view", {
      path: lastPath.slice(0, 256),
      ...attribution(url, referrer),
      ...details,
    });
  }

  const restore = ["pushState", "replaceState"].map(method => {
    const original = history[method];
    function wrapped(...args) {
      const result = original.apply(this, args);
      view();
      return result;
    }
    history[method] = wrapped;
    return () => { if (history[method] === wrapped) history[method] = original; };
  });
  const onHide = () => {
    away = true;
    finish();
  };
  const onShow = event => {
    if (!event.persisted) return;
    away = false;
    restored = true;
    view();
  };
  document.addEventListener("visibilitychange", view);
  window.addEventListener("pagehide", onHide);
  window.addEventListener("popstate", view);
  window.addEventListener("pageshow", onShow);
  view();
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", view);
    window.removeEventListener("pagehide", onHide);
    window.removeEventListener("popstate", view);
    window.removeEventListener("pageshow", onShow);
    for (const reset of restore) reset();
    finish();
  };
}

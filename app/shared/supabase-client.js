// Aroma & Velvet — shared Supabase client (Phase 1, customer app)
// Plain script (no modules, no bundler): load order in the page is
//   1. supabase-js CDN  2. app/shared/config.js  3. this file
//   4. the React/Babel app, which uses window.Aroma.
//
// Security rules enforced here:
// * Only the anon key is ever used in the browser. Never put the
//   service-role key in config.js or anywhere in app/.
// * The table-session token lives in sessionStorage only, never in
//   localStorage, and never in a URL after the QR scan. The cart draft
//   (local, unsubmitted items) may also live in sessionStorage — it is
//   not an order and is never treated as one.
// * No order/menu data is stored in localStorage. There is no
//   localStorage-as-database anywhere in Phase 1.

(function () {
  'use strict';

  var STORAGE = {
    token: 'av_session_token',
    tableId: 'av_table_id',
    cart: 'av_cart_draft',
    lang: 'av_lang'
  };

  function config() {
    return window.AROMA_CONFIG || {};
  }

  // True only when config.js has been filled in with real values.
  // The placeholder values from config.example.js deliberately fail here,
  // so the app shows a setup screen instead of fake data.
  function isConfigured() {
    var c = config();
    return !!(
      c.SUPABASE_URL &&
      c.SUPABASE_ANON_KEY &&
      c.SUPABASE_URL.indexOf('YOUR-PROJECT') === -1 &&
      c.SUPABASE_ANON_KEY.indexOf('YOUR-ANON-KEY') === -1 &&
      c.SUPABASE_URL.indexOf('supabase.co') !== -1
    );
  }

  function configError() {
    return new Error(
      'Supabase is not configured. Copy app/shared/config.example.js to ' +
      'app/shared/config.js and set SUPABASE_URL and SUPABASE_ANON_KEY ' +
      '(anon key only, never the service-role key).'
    );
  }

  // Memoised client. Throws a clear error instead of failing silently.
  function client() {
    if (!isConfigured()) throw configError();
    if (!window.supabase || !window.supabase.createClient) {
      throw new Error('Supabase JS failed to load from the CDN. Check your connection and reload.');
    }
    if (!window.__aromaClient) {
      window.__aromaClient = window.supabase.createClient(
        config().SUPABASE_URL,
        config().SUPABASE_ANON_KEY
      );
    }
    return window.__aromaClient;
  }

  // QR token from ?t=<qr_token>. Returns the token only when it looks
  // like a UUID; anything else is treated as "no QR scanned".
  function getQrToken() {
    var t = null;
    try {
      t = new URLSearchParams(window.location.search).get('t');
    } catch (e) {
      t = null;
    }
    if (!t) return null;
    t = t.trim();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t) ? t : null;
  }

  // --- session token: sessionStorage only ---------------------------------
  function getSessionToken() {
    try { return sessionStorage.getItem(STORAGE.token); } catch (e) { return null; }
  }
  function setSessionToken(token, tableId) {
    try {
      sessionStorage.setItem(STORAGE.token, token);
      if (tableId) sessionStorage.setItem(STORAGE.tableId, tableId);
    } catch (e) { /* private mode: token stays in memory only */ }
  }
  function getStoredTableId() {
    try { return sessionStorage.getItem(STORAGE.tableId); } catch (e) { return null; }
  }
  function clearSession() {
    try {
      sessionStorage.removeItem(STORAGE.token);
      sessionStorage.removeItem(STORAGE.tableId);
    } catch (e) {}
  }

  // --- cart draft: sessionStorage only, unsubmitted items ------------------
  function getCartDraft() {
    try {
      var raw = sessionStorage.getItem(STORAGE.cart);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }
  function setCartDraft(cart) {
    try { sessionStorage.setItem(STORAGE.cart, JSON.stringify(cart || [])); } catch (e) {}
  }
  function clearCartDraft() {
    try { sessionStorage.removeItem(STORAGE.cart); } catch (e) {}
  }

  // --- RPC / Edge Function wrappers ---------------------------------------
  // Throws an Error with the server message on failure, so the UI can
  // show it instead of pretending the call worked.
  async function callRpc(name, params) {
    var sb = client();
    var res = await sb.rpc(name, params || {});
    if (res.error) throw new Error(res.error.message || ('RPC ' + name + ' failed.'));
    return res.data;
  }

  // Invokes an Edge Function (create-order). Returns { data, error } so
  // the caller can distinguish "not deployed" from a validation error.
  // Never throws away the error into a fake success.
  async function invokeFunction(name, body) {
    var sb = client();
    var res = await sb.functions.invoke(name, { body: body });
    return res; // { data, error }
  }

  function defaultLang() {
    var c = config();
    return (c.DEFAULT_LANG === 'en' ? 'en' : 'ar');
  }

  window.Aroma = {
    config: config,
    isConfigured: isConfigured,
    client: client,
    getQrToken: getQrToken,
    getSessionToken: getSessionToken,
    setSessionToken: setSessionToken,
    getStoredTableId: getStoredTableId,
    clearSession: clearSession,
    getCartDraft: getCartDraft,
    setCartDraft: setCartDraft,
    clearCartDraft: clearCartDraft,
    callRpc: callRpc,
    invokeFunction: invokeFunction,
    defaultLang: defaultLang,
    STORAGE: STORAGE
  };
})();

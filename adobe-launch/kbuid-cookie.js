/*
 * Adobe Launch custom code for a shop whose server container is on another
 * domain (Intergamma: gamma.nl and karwei.nl, container on intergamma.cloud).
 *
 * Run this on every page, before any rule that sends an event to the server
 * container. It sets the first-party _kbuid cookie. The browser will not send
 * that cookie to the container, so the event has to carry the same value.
 *
 * In the Launch rule that forwards the event, add:
 *
 *   kbuid: window.kbGetVisitorId()
 *
 * On the Kickbite server tag, set Visitor ID cookie to "Only read a cookie
 * set on the website" and Visitor ID event field to kbuid. x-kb-uid is the
 * other event key that tag accepts. Use the same key here and on the tag.
 *
 * Settings below are the only configuration. requireConsent is off by
 * default, so existing installs set the visitor cookie on every page. Set
 * requireConsent to true to write and return an id only while the OneTrust
 * group is active. While that group is inactive, window.kbGetVisitorId()
 * returns ''. C0002 is the analytics group Intergamma uses today. It is
 * still a placeholder: confirm the group id with the customer before
 * turning the flag on. A later OneTrustGroupsUpdated event that drops the
 * group clears the cached id and the visitor cookie.
 * window.kbGetCustomerId() reads tracking-customerId (or customerCookieName).
 * An empty cookie means the visitor is logged out. Put that value on the
 * event as customer_id. This script does not read FPID: that cookie is
 * server-set and usually HttpOnly.
 * Acceptance hosts, including www.acceptatie.*, use ACCEPTANCE_COOKIE_NAME
 * so they do not adopt the production _kbuid cookie from the parent domain.
 * They are host-only; set acceptanceHostOnly to false to use the parent
 * Domain on those hosts too. A host that is not in the table logs once and
 * does nothing.
 * The max-age attribute is 400 days. Safari and iOS keep a script-set
 * cookie for 7 days, and for 24 hours when the landing URL is decorated
 * with an ad click id. A server-set FPID cookie can outlive that cap.
 *
 * Copyright 2026 Kickbite GmbH
 * Licensed under the Apache License, Version 2.0.
 */
(function () {
  'use strict';

  var COOKIE_NAME = '_kbuid';
  // Acceptance hosts also receive the parent-domain _kbuid. A separate name
  // keeps that production id untouched.
  var ACCEPTANCE_COOKIE_NAME = '_kbuid_acc';
  // Loyalty id on gamma.nl / karwei.nl. Empty when the visitor is logged out.
  var CUSTOMER_COOKIE_NAME = 'tracking-customerId';
  // 400 days as an attribute. Safari/iOS cap script-set cookies at 7 days
  // (24 hours after a link-decorated ad click). FPID is the longer-lived
  // server-set cookie; this file cannot read it when it is HttpOnly.
  var MAX_AGE = '34560000';
  var HEX = '0123456789abcdef';
  var VARIANT = '89ab';

  // Placeholder. Intergamma's analytics group is C0002 today. Confirm the
  // id with the customer before setting requireConsent to true.
  var CONSENT_GROUP = 'C0002';
  // Off by default. Existing installs set the visitor cookie on every page.
  var requireConsent = false;

  // Acceptance shops do not share the production parent cookie.
  var acceptanceHostOnly = true;

  var DOMAIN_BY_HOST = {
    'gamma.nl': '.gamma.nl',
    'www.gamma.nl': '.gamma.nl',
    'karwei.nl': '.karwei.nl',
    'www.karwei.nl': '.karwei.nl',
    'acceptatie.gamma.nl': '.gamma.nl',
    'www.acceptatie.gamma.nl': '.gamma.nl',
    'acceptatie.karwei.nl': '.karwei.nl',
    'www.acceptatie.karwei.nl': '.karwei.nl',
    'acceptie.karwei.nl': '.karwei.nl',
    'www.acceptie.karwei.nl': '.karwei.nl'
  };

  var ACCEPTANCE_HOST = {
    'acceptatie.gamma.nl': true,
    'www.acceptatie.gamma.nl': true,
    'acceptatie.karwei.nl': true,
    'www.acceptatie.karwei.nl': true,
    'acceptie.karwei.nl': true,
    'www.acceptie.karwei.nl': true
  };

  var loggedUnknownHost = {};

  function install(overrides) {
    var cfg = configFrom(overrides);
    var win = currentWindow();
    var state = {cached: '', latestGroups: undefined};
    function getter() {
      try {
        if (!consentGranted(win, cfg, state)) {
          state.cached = '';
          return '';
        }
        if (state.cached) return state.cached;
        var value = ensureVisitorId(win, currentDocument(), cfg, state);
        if (value) state.cached = value;
        return value;
      } catch (ignore) {
        try {
          if (!consentGranted(win, cfg, state)) return '';
        } catch (ignoreConsent) {}
        return state.cached || '';
      }
    }
    function customerGetter() {
      try {
        if (!win || !win.location) return '';
        if (domainForHost(win.location.hostname, cfg) === null) return '';
        if (!consentGranted(win, cfg, state)) return '';
        return readCustomerId(currentDocument(), cfg);
      } catch (ignore) {
        return '';
      }
    }
    try {
      if (win) {
        win.kbGetVisitorId = getter;
        win.kbGetCustomerId = customerGetter;
        bindConsentListener(win, function (event) {
          onConsentUpdated(win, cfg, state, event);
        });
      }
    } catch (ignore) {}
    return getter();
  }

  function configFrom(overrides) {
    var cfg = {
      requireConsent: requireConsent,
      consentGroup: CONSENT_GROUP,
      acceptanceHostOnly: acceptanceHostOnly,
      customerCookieName: CUSTOMER_COOKIE_NAME
    };
    if (!overrides) return cfg;
    if (overrides.requireConsent !== undefined) cfg.requireConsent = !!overrides.requireConsent;
    if (overrides.consentGroup) cfg.consentGroup = String(overrides.consentGroup);
    if (overrides.acceptanceHostOnly !== undefined) {
      cfg.acceptanceHostOnly = !!overrides.acceptanceHostOnly;
    }
    if (overrides.customerCookieName) {
      cfg.customerCookieName = String(overrides.customerCookieName);
    }
    return cfg;
  }

  function currentWindow() {
    try {
      if (typeof window !== 'undefined' && window) return window;
    } catch (ignore) {}
    return null;
  }

  function currentDocument() {
    try {
      if (typeof document !== 'undefined' && document) return document;
    } catch (ignore) {}
    return null;
  }

  function onConsentUpdated(win, cfg, state, event) {
    try {
      var detail = event && event.detail;
      // OneTrust's detail is the active group list. Anything else is ignored
      // and the current OnetrustActiveGroups / OptanonActiveGroups are read.
      if (isConsentDetail(detail)) state.latestGroups = detail;
      else state.latestGroups = undefined;
    } catch (ignore) {
      state.latestGroups = undefined;
    }
    try {
      if (!cfg.requireConsent) return;
      if (!consentGranted(win, cfg, state)) {
        state.cached = '';
        clearVisitorCookie(win, currentDocument(), cfg);
      } else {
        state.cached = '';
      }
    } catch (ignore) {}
  }

  function isConsentDetail(detail) {
    if (typeof detail === 'string') return detail.length > 0;
    if (detail && typeof detail.join === 'function') return true;
    return false;
  }

  function bindConsentListener(win, onChange) {
    if (!win || typeof win.addEventListener !== 'function') return;
    try {
      win.addEventListener('OneTrustGroupsUpdated', onChange);
    } catch (ignore) {}
  }

  function ensureVisitorId(win, doc, cfg, state) {
    try {
      if (!win || !doc || !win.location) return '';
      var domain = domainForHost(win.location.hostname, cfg);
      if (domain === null) return '';
      if (!consentGranted(win, cfg, state)) return '';
      var name = cookieNameForHost(win.location.hostname);
      var current = safeReadCookie(doc, name);
      var value = isVisitorId(current) ? current : createUuid();
      try {
        writeCookie(doc, name, value, domain);
      } catch (ignoreWrite) {}
      return value;
    } catch (ignore) {
      return '';
    }
  }

  function safeReadCookie(doc, name) {
    try {
      return readCookie(doc, name);
    } catch (ignore) {
      return '';
    }
  }

  function cookieNameForHost(hostname) {
    var host = String(hostname || '').toLowerCase();
    if (ACCEPTANCE_HOST[host]) return ACCEPTANCE_COOKIE_NAME;
    return COOKIE_NAME;
  }

  function domainForHost(hostname, cfg) {
    var host = String(hostname || '').toLowerCase();
    if (ACCEPTANCE_HOST[host]) {
      if (cfg.acceptanceHostOnly) return '';
      return DOMAIN_BY_HOST[host] || '';
    }
    if (Object.prototype.hasOwnProperty.call(DOMAIN_BY_HOST, host)) {
      return DOMAIN_BY_HOST[host];
    }
    logUnknownHost(host);
    return null;
  }

  function logUnknownHost(host) {
    if (!host || loggedUnknownHost[host]) return;
    loggedUnknownHost[host] = true;
    try {
      if (typeof console !== 'undefined' && console && typeof console.log === 'function') {
        console.log(
          'Kickbite visitor id: host is not in the domain table, no cookie was set (' +
          host + ')'
        );
      }
    } catch (ignore) {}
  }

  function consentGranted(win, cfg, state) {
    if (!cfg.requireConsent) return true;
    var groups = readActiveGroups(win, state);
    if (groups === undefined || groups === null || groups === '') return false;
    return groupListHas(groups, cfg.consentGroup);
  }

  function readActiveGroups(win, state) {
    if (state && state.latestGroups !== undefined) return state.latestGroups;
    if (!win) return undefined;
    var names = ['OnetrustActiveGroups', 'OptanonActiveGroups'];
    var i;
    for (i = 0; i < names.length; i++) {
      try {
        var value = win[names[i]];
        if (value !== undefined && value !== null && value !== '') return value;
      } catch (ignore) {}
    }
    return undefined;
  }

  // OptanonActiveGroups is a comma-wrapped list such as ",C0001,C0002,".
  // The group id matches one entry, so C0002 does not match C00020.
  function groupListHas(groups, groupId) {
    var wanted = stripEdgeCommas(trim(groupId));
    if (!wanted) return false;
    var parts;
    if (typeof groups !== 'string' && groups && typeof groups.join === 'function') {
      parts = groups;
    } else {
      parts = String(groups).split(',');
    }
    var i;
    for (i = 0; i < parts.length; i++) {
      if (stripEdgeCommas(trim(parts[i])) === wanted) return true;
    }
    return false;
  }

  function stripEdgeCommas(value) {
    var s = value;
    while (s.charAt(0) === ',') s = trim(s.substring(1));
    while (s.length && s.charAt(s.length - 1) === ',') s = trim(s.substring(0, s.length - 1));
    return s;
  }

  function readCookie(doc, name) {
    var raw = doc.cookie;
    if (!raw) return '';
    var parts = String(raw).split(';');
    var prefix = name + '=';
    var i;
    for (i = 0; i < parts.length; i++) {
      var part = trim(parts[i]);
      if (part.indexOf(prefix) === 0) return part.substring(prefix.length);
    }
    return '';
  }

  function writeCookie(doc, name, value, domain) {
    var cookie = name + '=' + value +
      '; path=/; max-age=' + MAX_AGE + '; Secure; SameSite=Lax';
    if (domain) cookie += '; Domain=' + domain;
    doc.cookie = cookie;
  }

  function clearVisitorCookie(win, doc, cfg) {
    try {
      if (!win || !doc || !win.location) return;
      var domain = domainForHost(win.location.hostname, cfg);
      if (domain === null) return;
      var name = cookieNameForHost(win.location.hostname);
      var cookie = name + '=; path=/; max-age=0; Secure; SameSite=Lax';
      if (domain) cookie += '; Domain=' + domain;
      doc.cookie = cookie;
    } catch (ignore) {}
  }

  function readCustomerId(doc, cfg) {
    if (!doc || !cfg.customerCookieName) return '';
    var value = safeReadCookie(doc, cfg.customerCookieName);
    if (!value) return '';
    return trim(decodeCookieValue(value));
  }

  function decodeCookieValue(value) {
    var plus = '';
    var i;
    for (i = 0; i < value.length; i++) {
      plus += value.charAt(i) === '+' ? ' ' : value.charAt(i);
    }
    try {
      return decodeURIComponent(plus);
    } catch (ignore) {
      return value;
    }
  }

  function createUuid() {
    var bytes = randomBytes(16);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    var hex = '';
    var i;
    for (i = 0; i < 16; i++) {
      var b = bytes[i];
      hex += HEX.charAt(b >> 4) + HEX.charAt(b & 15);
    }
    return hex.substring(0, 8) + '-' +
      hex.substring(8, 12) + '-' +
      hex.substring(12, 16) + '-' +
      hex.substring(16, 20) + '-' +
      hex.substring(20);
  }

  function randomBytes(n) {
    var cryptoObj = findCrypto();
    if (cryptoObj && typeof Uint8Array === 'function') {
      try {
        var buf = new Uint8Array(n);
        cryptoObj.getRandomValues(buf);
        return buf;
      } catch (ignore) {}
    }
    var out = [];
    var i;
    for (i = 0; i < n; i++) out.push(Math.floor(Math.random() * 256));
    return out;
  }

  function findCrypto() {
    // Page scripts see Web Crypto as window.crypto. A bare crypto lookup is
    // avoided so this file can be tested in Node, where that name is built in.
    try {
      if (typeof window !== 'undefined' && window && window.crypto &&
          typeof window.crypto.getRandomValues === 'function') {
        return window.crypto;
      }
    } catch (ignore) {}
    try {
      if (typeof self !== 'undefined' && self && self.crypto &&
          typeof self.crypto.getRandomValues === 'function') {
        return self.crypto;
      }
    } catch (ignore) {}
    return null;
  }

  // Same shape template.tpl accepts: lowercase UUID version 4.
  function isVisitorId(value) {
    if (typeof value !== 'string' || value.length !== 36) return false;
    var i;
    for (i = 0; i < 36; i++) {
      var ch = value.charAt(i);
      if (i === 8 || i === 13 || i === 18 || i === 23) {
        if (ch !== '-') return false;
        continue;
      }
      if (i === 14) {
        if (ch !== '4') return false;
        continue;
      }
      if (i === 19) {
        if (VARIANT.indexOf(ch) < 0) return false;
        continue;
      }
      if (HEX.indexOf(ch) < 0) return false;
    }
    return true;
  }

  function trim(value) {
    return String(value || '').replace(/^\s+/, '').replace(/\s+$/, '');
  }

  // Node tests load this file with require. A browser, including Adobe Launch,
  // runs it immediately. A page that also has a module global still runs.
  var exporting = false;
  try {
    exporting = typeof module === 'object' && !!module && !!module.exports &&
      (typeof window === 'undefined' || !window.document);
  } catch (ignoreExport) {}
  if (exporting) {
    module.exports = install;
  } else {
    try {
      install();
    } catch (ignore) {}
  }
})();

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
 * Settings below are the only configuration. requireConsent is off, so the
 * cookie is set on every page. Set it to true to write only when the
 * OneTrust group is active. While that group is inactive,
 * window.kbGetVisitorId() returns ''. C0002 is a placeholder: confirm the
 * group id with the customer before turning the flag on.
 * Acceptance hosts use ACCEPTANCE_COOKIE_NAME so they do not adopt the
 * production _kbuid cookie from the parent domain. They are host-only; set
 * acceptanceHostOnly to false to use the parent Domain on those hosts too.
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
  var MAX_AGE = '34560000';
  var HEX = '0123456789abcdef';
  var VARIANT = '89ab';

  // Placeholder. Confirm this OneTrust group id with the customer before use.
  var CONSENT_GROUP = 'C0002';
  var requireConsent = false;

  // Acceptance shops do not share the production parent cookie.
  var acceptanceHostOnly = true;

  var DOMAIN_BY_HOST = {
    'gamma.nl': '.gamma.nl',
    'www.gamma.nl': '.gamma.nl',
    'karwei.nl': '.karwei.nl',
    'www.karwei.nl': '.karwei.nl',
    'acceptatie.gamma.nl': '.gamma.nl',
    'acceptatie.karwei.nl': '.karwei.nl',
    'acceptie.karwei.nl': '.karwei.nl'
  };

  var ACCEPTANCE_HOST = {
    'acceptatie.gamma.nl': true,
    'acceptatie.karwei.nl': true,
    'acceptie.karwei.nl': true
  };

  function install(overrides) {
    var cfg = configFrom(overrides);
    var win = currentWindow();
    var cached = '';
    function getter() {
      try {
        if (cached) return cached;
        var value = ensureVisitorId(win, currentDocument(), cfg);
        if (value) cached = value;
        return value;
      } catch (ignore) {
        return cached || '';
      }
    }
    try {
      if (win) win.kbGetVisitorId = getter;
    } catch (ignore) {}
    return getter();
  }

  function configFrom(overrides) {
    var cfg = {
      requireConsent: requireConsent,
      consentGroup: CONSENT_GROUP,
      acceptanceHostOnly: acceptanceHostOnly
    };
    if (!overrides) return cfg;
    if (overrides.requireConsent !== undefined) cfg.requireConsent = !!overrides.requireConsent;
    if (overrides.consentGroup) cfg.consentGroup = String(overrides.consentGroup);
    if (overrides.acceptanceHostOnly !== undefined) {
      cfg.acceptanceHostOnly = !!overrides.acceptanceHostOnly;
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

  function ensureVisitorId(win, doc, cfg) {
    try {
      if (!win || !doc || !win.location) return '';
      var domain = domainForHost(win.location.hostname, cfg);
      if (domain === null) return '';
      if (!consentGranted(win, cfg)) return '';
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
    return null;
  }

  function consentGranted(win, cfg) {
    if (!cfg.requireConsent) return true;
    var groups;
    try {
      groups = win.OnetrustActiveGroups;
    } catch (ignore) {
      return false;
    }
    if (groups === undefined || groups === null) return false;
    var parts = String(groups).split(',');
    var i;
    for (i = 0; i < parts.length; i++) {
      if (trim(parts[i]) === cfg.consentGroup) return true;
    }
    return false;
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

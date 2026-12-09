___TERMS_OF_SERVICE___

By creating or modifying this file you agree to Google Tag Manager's Community
Template Gallery Developer Terms of Service available at
https://developers.google.com/tag-manager/gallery-tos (or such other URL as
Google may provide), as modified from time to time.

___INFO___

{
  "type": "TAG",
  "id": "cvt_temp_public_id",
  "version": 1,
  "securityGroups": [],
  "displayName": "Kickbite Server-Side Tag",
  "description": "Sends page, product, cart, checkout, and purchase events from your server container to Kickbite, and stores a first-party visitor ID in the _kbuid cookie. See https://kickbite.io.",
  "categories": ["ANALYTICS", "ATTRIBUTION"],
  "brand": {
    "id": "brand_dummy",
    "displayName": "Kickbite",
    "thumbnail": ""
  },
  "containerContexts": ["SERVER"]
}


___TEMPLATE_PARAMETERS___

[
  {
    "type": "TEXT",
    "name": "appId",
    "displayName": "App ID",
    "simpleValueType": true,
    "valueHint": "sugarshape",
    "valueValidators": [
      {
        "type": "NON_EMPTY"
      }
    ],
    "help": "The App ID Kickbite gave you. Example: sugarshape."
  },
  {
    "type": "TEXT",
    "name": "marketId",
    "displayName": "Market ID",
    "simpleValueType": true,
    "valueHint": "DE",
    "help": "Leave empty unless Kickbite gave you a market ID, for example DE."
  },
  {
    "type": "SELECT",
    "name": "eventNameMode",
    "displayName": "Event name",
    "macrosInSelect": false,
    "selectItems": [
      {
        "value": "pageview",
        "displayValue": "Always send pageview"
      },
      {
        "value": "event_name",
        "displayValue": "Send the GA4 event name"
      }
    ],
    "simpleValueType": true,
    "defaultValue": "pageview",
    "help": "Kickbite accepts pageview on every event. Send the GA4 event name only if Kickbite asks you to."
  },
  {
    "type": "SELECT",
    "name": "cookieMode",
    "displayName": "Visitor ID cookie",
    "macrosInSelect": false,
    "selectItems": [
      {
        "value": "server",
        "displayValue": "Set the cookie on the website"
      },
      {
        "value": "client",
        "displayValue": "Only read a cookie set on the website"
      }
    ],
    "simpleValueType": true,
    "defaultValue": "server",
    "help": "Set the cookie here unless your site cannot set cookies from the server container. Then choose to only read a cookie your website sets, for example with Adobe Launch."
  },
  {
    "type": "TEXT",
    "name": "cookieDomain",
    "displayName": "Cookie domain",
    "simpleValueType": true,
    "valueHint": ".gamma.nl",
    "help": "Leave empty to use the website root domain. Set a domain, for example .gamma.nl, only when the cookie must use that exact domain."
  },
  {
    "type": "TEXT",
    "name": "customerId",
    "displayName": "Hashed customer ID",
    "simpleValueType": true,
    "help": "Optional. A customer ID that is already a SHA-256 hash. This tag does not hash it again. Map a variable that is empty when the visitor is not logged in."
  },
  {
    "type": "CHECKBOX",
    "name": "requireAnalyticsConsent",
    "checkboxText": "Require analytics consent",
    "simpleValueType": true,
    "defaultValue": false,
    "help": "Leave this unchecked to send every tracked event. When checked, the tag sets no cookie and sends nothing only if analytics consent is explicitly denied. A hit with no consent signal is still sent."
  }
]


___SANDBOXED_JS_FOR_SERVER___

// Copyright 2026 Kickbite GmbH
// Licensed under the Apache License, Version 2.0.

const JSON = require('JSON');
const Math = require('Math');
const generateRandom = require('generateRandom');
const getCookieValues = require('getCookieValues');
const getEventData = require('getEventData');
const getTimestampMillis = require('getTimestampMillis');
const getType = require('getType');
const logToConsole = require('logToConsole');
const makeNumber = require('makeNumber');
const makeString = require('makeString');
const parseUrl = require('parseUrl');
const sendHttpRequest = require('sendHttpRequest');
const setCookie = require('setCookie');
const sha256Sync = require('sha256Sync');

// Payload encoding, chosen to match the 4 Nov 2026 Kickbite guides and the
// 1 Jul 2026 forward-only tag where that tag was not wrong:
// - c is a JSON object (the old tag sent an object). Keys with no value are
//   omitted. The old tag sent nulls; the guides say to leave c empty and
//   their example omits an empty g2, so nulls are not sent. With no values,
//   c is {}.
// - d is a JSON string (the old tag sent the string "[]"). The string is a
//   one-element array of {ip, ua, customer_id}. ip is the SHA-256 hex of
//   ip_override with no salt. ua is the raw user_agent. customer_id is the
//   setting value, included only when it is set, and is not hashed again.
// - cid and cr are added only on purchase. The old tag sent them empty on
//   other events; the guides say they are purchase only.
// - uid is only the _kbuid cookie. The old tag also read event-data uid
//   fields, which can be a different identifier.

const ENDPOINT = 'https://tr.kickbite.io/tr';
const COOKIE_NAME = '_kbuid';
const COOKIE_MAX_AGE = 34560000;
const HEX = '0123456789abcdef';
const VARIANT = '89ab';

const TRACKED_EVENTS = {
  page_view: true,
  view_item: true,
  view_item_list: true,
  add_to_cart: true,
  begin_checkout: true,
  purchase: true
};

const EVENT_KEYS = [
  'event_name',
  'event',
  'ga4_event',
  'analytics_storage',
  'x-ga-gcs',
  'gcs',
  'hasGivenConsent',
  'has_given_consent',
  'page_location',
  'pageUrl',
  'page_url',
  'event_source_url',
  'actual_url',
  'page_referrer',
  'referrer',
  'document_referrer',
  'transaction_id',
  'order_id',
  'orderId',
  'order_name',
  'orderName',
  'checkout_id',
  'checkoutId',
  'checkout_token',
  'checkoutToken',
  'net_value_wo_shipping',
  'netValueWoShipping',
  'value',
  'shipping',
  'event_time_msec',
  'event_timestamp',
  'timestamp',
  'event_time',
  'ip_override',
  'user_agent',
  'facebookId',
  'facebook_id',
  'fbp',
  '_fbp',
  'googleAnalyticsId',
  'google_analytics_id',
  'ga_client_id',
  'client_id',
  'ga_cookie',
  '_ga',
  'gclid',
  'googleClickId',
  'google_click_id',
  '_gcl_aw',
  'googleAdsCookie',
  'google_ads_cookie'
];

function run() {
  const eventData = readEventData();
  const eventName = getIncomingEventName(eventData);

  if (!TRACKED_EVENTS[eventName]) {
    log('Skipped event ' + eventName);
    return data.gtmOnSuccess();
  }

  if (data.requireAnalyticsConsent === true && analyticsDenied(eventData)) {
    log('Skipped, analytics consent denied');
    return data.gtmOnSuccess();
  }

  const appId = cleanString(data.appId);
  if (!appId) {
    log('Missing App ID');
    return data.gtmOnFailure();
  }

  const pageUrl = getPageUrl(eventData);
  if (!pageUrl) {
    log('Missing page URL');
    return data.gtmOnFailure();
  }

  const isPurchase = eventName === 'purchase';
  let conversionId = '';
  let conversionRevenue = '';
  if (isPurchase) {
    conversionId = getConversionId(eventData);
    conversionRevenue = getConversionRevenue(eventData);
    if (!conversionId || conversionRevenue === '') {
      log('Purchase missing order id or revenue');
      return data.gtmOnFailure();
    }
  }

  const existingUid = cookieValue(COOKIE_NAME);
  let uid = existingUid;
  if (!uid) {
    if (data.cookieMode === 'client') {
      log('Skipped, no _kbuid cookie in read-only mode');
      return data.gtmOnSuccess();
    }
    uid = createUuid();
  }

  if (data.cookieMode !== 'client') {
    setCookie(COOKIE_NAME, uid, {
      domain: cleanString(data.cookieDomain) || 'auto',
      path: '/',
      'max-age': COOKIE_MAX_AGE,
      secure: true,
      sameSite: 'lax',
      httpOnly: false
    });
    log(existingUid ? 'Visitor cookie refreshed' : 'Visitor cookie set');
  }

  const timestamp = getEventTimestampMillis(eventData);
  const device = {};
  const ip = cleanString(eventData.ip_override);
  if (ip) {
    device.ip = sha256Sync(ip, {outputEncoding: 'hex'});
  }
  const userAgent = cleanString(eventData.user_agent);
  if (userAgent) {
    device.ua = userAgent;
  }
  const customerId = cleanString(data.customerId);
  if (customerId) {
    device.customer_id = customerId;
  }

  const postBody = {
    ev: data.eventNameMode === 'event_name' ? eventName : 'pageview',
    aid: appId,
    mid: cleanString(data.marketId),
    uid: uid,
    u: pageUrl,
    r: getReferrer(eventData),
    i: timestamp,
    f: timestamp,
    d: JSON.stringify([device]),
    c: getAdvertisingIds(eventData)
  };

  if (isPurchase) {
    postBody.cid = conversionId;
    postBody.cr = conversionRevenue;
  }
  postBody.vv = '1.0';

  return sendHttpRequest(ENDPOINT, {
    headers: {
      'Content-Type': 'application/json'
    },
    method: 'POST'
  }, JSON.stringify(postBody)).then(function(result) {
    const statusCode = result && result.statusCode;
    if (statusCode >= 200 && statusCode < 300) {
      data.gtmOnSuccess();
      return;
    }
    log('Request failed with status ' + statusCode);
    data.gtmOnFailure();
  }, function() {
    log('Request failed');
    data.gtmOnFailure();
  });
}

function readEventData() {
  const eventData = {};
  for (let i = 0; i < EVENT_KEYS.length; i++) {
    const key = EVENT_KEYS[i];
    const value = getEventData(key);
    if (value !== undefined) eventData[key] = value;
  }
  copyChild(eventData, 'consent_state', 'analytics_storage');
  copyChild(eventData, 'common_cookie', '_fbp');
  copyChild(eventData, 'common_cookie', '_ga');
  copyChild(eventData, 'common_cookie', '_gcl_aw');
  return eventData;
}

function copyChild(eventData, parent, child) {
  const value = getEventData(parent + '.' + child);
  if (value === undefined) return;
  if (getType(eventData[parent]) !== 'object') eventData[parent] = {};
  eventData[parent][child] = value;
}

function log(message) {
  logToConsole('Kickbite Server-Side Tag: ' + message);
}

function createUuid() {
  return hex(8) + '-' + hex(4) + '-4' + hex(3) + '-' +
    VARIANT.charAt(Math.floor(generateRandom(0, 3))) + hex(3) + '-' + hex(12);
}

function hex(n) {
  let out = '';
  for (let i = 0; i < n; i++) {
    out += HEX.charAt(Math.floor(generateRandom(0, 15)));
  }
  return out;
}

function cookieValue(name) {
  const values = getCookieValues(name);
  if (getType(values) !== 'array' || values.length < 1) return '';
  return cleanString(values[0]);
}

function getIncomingEventName(eventData) {
  return cleanString(
    eventData.event_name ||
    eventData.event ||
    eventData.ga4_event ||
    ''
  );
}

function getAdvertisingIds(eventData) {
  const c = {};
  const fbp = cookieValue('_fbp') || getFacebookBrowserId(eventData);
  const ga = cookieValue('_ga') || getGoogleAnalyticsId(eventData);
  const gclid = getGoogleClickId(eventData);
  const gclAw = cookieValue('_gcl_aw') || getGoogleAdsCookie(eventData);
  if (fbp) c.f = fbp;
  if (ga) c.g = ga;
  if (gclid) c.g1 = gclid;
  if (gclAw) c.g2 = gclAw;
  return c;
}

function getFacebookBrowserId(eventData) {
  if (eventData.facebookId) return cleanString(eventData.facebookId);
  if (eventData.facebook_id) return cleanString(eventData.facebook_id);
  if (eventData.fbp) return cleanString(eventData.fbp);
  if (eventData._fbp) return cleanString(eventData._fbp);
  if (getType(eventData.common_cookie) === 'object' && eventData.common_cookie._fbp) {
    return cleanString(eventData.common_cookie._fbp);
  }
  return '';
}

function getGoogleAnalyticsId(eventData) {
  if (eventData.googleAnalyticsId) return cleanString(eventData.googleAnalyticsId);
  if (eventData.google_analytics_id) return cleanString(eventData.google_analytics_id);
  if (eventData.ga_client_id) return cleanString(eventData.ga_client_id);
  if (eventData.client_id) return cleanString(eventData.client_id);
  if (eventData.ga_cookie) return cleanString(eventData.ga_cookie);
  if (eventData._ga) return cleanString(eventData._ga);
  if (getType(eventData.common_cookie) === 'object' && eventData.common_cookie._ga) {
    return cleanString(eventData.common_cookie._ga);
  }
  return '';
}

function getGoogleClickId(eventData) {
  const fromEvent = cleanString(
    eventData.gclid ||
    eventData.googleClickId ||
    eventData.google_click_id ||
    ''
  );
  if (fromEvent) return fromEvent;
  return gclidFromPageUrl(getPageUrl(eventData));
}

function gclidFromPageUrl(pageUrl) {
  if (!pageUrl) return '';
  const parsed = parseUrl(pageUrl);
  if (!parsed || getType(parsed.searchParams) !== 'object') return '';
  const gclid = parsed.searchParams.gclid;
  if (getType(gclid) === 'array') return cleanString(gclid[0]);
  return cleanString(gclid);
}

function getGoogleAdsCookie(eventData) {
  if (eventData._gcl_aw) return cleanString(eventData._gcl_aw);
  if (eventData.googleAdsCookie) return cleanString(eventData.googleAdsCookie);
  if (eventData.google_ads_cookie) return cleanString(eventData.google_ads_cookie);
  if (getType(eventData.common_cookie) === 'object' && eventData.common_cookie._gcl_aw) {
    return cleanString(eventData.common_cookie._gcl_aw);
  }
  return '';
}

function getPageUrl(eventData) {
  return cleanString(
    eventData.page_location ||
    eventData.pageUrl ||
    eventData.page_url ||
    eventData.event_source_url ||
    eventData.actual_url ||
    ''
  );
}

function getReferrer(eventData) {
  return cleanString(
    eventData.page_referrer ||
    eventData.referrer ||
    eventData.document_referrer ||
    ''
  );
}

function getConversionId(eventData) {
  return cleanString(
    eventData.transaction_id ||
    eventData.order_id ||
    eventData.orderId ||
    eventData.order_name ||
    eventData.orderName ||
    eventData.checkout_id ||
    eventData.checkoutId ||
    eventData.checkout_token ||
    eventData.checkoutToken ||
    ''
  );
}

function getConversionRevenue(eventData) {
  const net = firstDefined(
    eventData.net_value_wo_shipping,
    eventData.netValueWoShipping
  );
  if (net !== undefined) return formatRevenue(net);

  if (eventData.value === undefined || eventData.value === null || eventData.value === '') {
    return '';
  }
  if (eventData.shipping === undefined || eventData.shipping === null || eventData.shipping === '') {
    return formatRevenue(eventData.value);
  }

  const gross = makeNumber(eventData.value);
  const shipping = makeNumber(eventData.shipping);
  if (gross !== gross || shipping !== shipping) return '';
  return formatRevenue(Math.round((gross - shipping) * 100) / 100);
}

function formatRevenue(value) {
  if (value === undefined || value === null || value === '') return '';

  if (getType(value) === 'string') {
    const trimmed = cleanString(value);
    if (isDecimal(trimmed)) return trimmed;
  }

  const numericValue = makeNumber(value);
  if (numericValue === 0) return '0';
  if (numericValue !== numericValue || (!numericValue && numericValue !== 0)) return '';
  return makeString(numericValue);
}

function isDecimal(str) {
  let start = 0;
  if (str.charAt(0) === '-') start = 1;
  if (start >= str.length) return false;

  let dot = false;
  let digits = false;
  for (let i = start; i < str.length; i++) {
    const ch = str.charAt(i);
    if (ch === '.') {
      if (dot) return false;
      dot = true;
      continue;
    }
    if (ch < '0' || ch > '9') return false;
    digits = true;
  }
  return digits;
}

function getEventTimestampMillis(eventData) {
  let timestamp = firstDefined(
    eventData.event_time_msec,
    eventData.event_timestamp,
    eventData.timestamp,
    eventData.event_time,
    ''
  );

  if (timestamp === undefined || timestamp === null || timestamp === '') {
    return getTimestampMillis();
  }

  timestamp = makeNumber(timestamp);
  if (!timestamp || timestamp < 0) return getTimestampMillis();

  if (timestamp > 100000000000000) timestamp = timestamp / 1000;
  if (timestamp < 100000000000) timestamp = timestamp * 1000;
  return Math.floor(timestamp);
}

// Server templates have no isConsentGranted API. gcs is
// G1<ad_storage><analytics_storage>, so the analytics bit is the fourth
// character. The tag blocks only on an explicit denial. No signal is allowed.
function analyticsDenied(eventData) {
  const direct = consentBit(eventData.analytics_storage);
  if (direct === true) return false;
  if (direct === false) return true;

  if (getType(eventData.consent_state) === 'object') {
    const nested = consentBit(eventData.consent_state.analytics_storage);
    if (nested === true) return false;
    if (nested === false) return true;
  }

  const gcs = cleanString(eventData['x-ga-gcs'] || eventData.gcs || '');
  if (gcs.length >= 4 && gcs.charAt(0) === 'G' && gcs.charAt(1) === '1') {
    if (gcs.charAt(3) === '0') return true;
    if (gcs.charAt(3) === '1') return false;
  }

  if (eventData.hasGivenConsent === false || eventData.has_given_consent === false) {
    return true;
  }
  return false;
}

function consentBit(value) {
  if (value === true || value === 'granted') return true;
  if (value === false || value === 'denied') return false;
  return undefined;
}

function cleanString(value) {
  if (value === undefined || value === null) return '';
  const str = makeString(value).trim();
  if (str === 'undefined' || str === 'null') return '';
  return str;
}

function firstDefined() {
  for (let i = 0; i < arguments.length; i++) {
    if (arguments[i] !== undefined && arguments[i] !== null && arguments[i] !== '') {
      return arguments[i];
    }
  }
  return undefined;
}

return run();


___SERVER_PERMISSIONS___

[
  {
    "instance": {
      "key": {
        "publicId": "read_event_data",
        "versionId": "1"
      },
      "param": [
        {
          "key": "keyPatterns",
          "value": {
            "type": 2,
            "listItem": [
              {"type": 1, "string": "event_name"},
              {"type": 1, "string": "event"},
              {"type": 1, "string": "ga4_event"},
              {"type": 1, "string": "analytics_storage"},
              {"type": 1, "string": "x-ga-gcs"},
              {"type": 1, "string": "gcs"},
              {"type": 1, "string": "hasGivenConsent"},
              {"type": 1, "string": "has_given_consent"},
              {"type": 1, "string": "page_location"},
              {"type": 1, "string": "pageUrl"},
              {"type": 1, "string": "page_url"},
              {"type": 1, "string": "event_source_url"},
              {"type": 1, "string": "actual_url"},
              {"type": 1, "string": "page_referrer"},
              {"type": 1, "string": "referrer"},
              {"type": 1, "string": "document_referrer"},
              {"type": 1, "string": "transaction_id"},
              {"type": 1, "string": "order_id"},
              {"type": 1, "string": "orderId"},
              {"type": 1, "string": "order_name"},
              {"type": 1, "string": "orderName"},
              {"type": 1, "string": "checkout_id"},
              {"type": 1, "string": "checkoutId"},
              {"type": 1, "string": "checkout_token"},
              {"type": 1, "string": "checkoutToken"},
              {"type": 1, "string": "net_value_wo_shipping"},
              {"type": 1, "string": "netValueWoShipping"},
              {"type": 1, "string": "value"},
              {"type": 1, "string": "shipping"},
              {"type": 1, "string": "event_time_msec"},
              {"type": 1, "string": "event_timestamp"},
              {"type": 1, "string": "timestamp"},
              {"type": 1, "string": "event_time"},
              {"type": 1, "string": "ip_override"},
              {"type": 1, "string": "user_agent"},
              {"type": 1, "string": "facebookId"},
              {"type": 1, "string": "facebook_id"},
              {"type": 1, "string": "fbp"},
              {"type": 1, "string": "_fbp"},
              {"type": 1, "string": "googleAnalyticsId"},
              {"type": 1, "string": "google_analytics_id"},
              {"type": 1, "string": "ga_client_id"},
              {"type": 1, "string": "client_id"},
              {"type": 1, "string": "ga_cookie"},
              {"type": 1, "string": "_ga"},
              {"type": 1, "string": "gclid"},
              {"type": 1, "string": "googleClickId"},
              {"type": 1, "string": "google_click_id"},
              {"type": 1, "string": "_gcl_aw"},
              {"type": 1, "string": "googleAdsCookie"},
              {"type": 1, "string": "google_ads_cookie"},
              {"type": 1, "string": "consent_state.analytics_storage"},
              {"type": 1, "string": "common_cookie._fbp"},
              {"type": 1, "string": "common_cookie._ga"},
              {"type": 1, "string": "common_cookie._gcl_aw"}
            ]
          }
        },
        {
          "key": "eventDataAccess",
          "value": {
            "type": 1,
            "string": "specific"
          }
        }
      ]
    },
    "clientAnnotations": {
      "isEditedByUser": true
    },
    "isRequired": true
  },
  {
    "instance": {
      "key": {
        "publicId": "send_http",
        "versionId": "1"
      },
      "param": [
        {
          "key": "allowedUrls",
          "value": {
            "type": 1,
            "string": "specific"
          }
        },
        {
          "key": "urls",
          "value": {
            "type": 2,
            "listItem": [
              {
                "type": 1,
                "string": "https://tr.kickbite.io/*"
              }
            ]
          }
        }
      ]
    },
    "clientAnnotations": {
      "isEditedByUser": true
    },
    "isRequired": true
  },
  {
    "instance": {
      "key": {
        "publicId": "get_cookies",
        "versionId": "1"
      },
      "param": [
        {
          "key": "cookieAccess",
          "value": {
            "type": 1,
            "string": "specific"
          }
        },
        {
          "key": "cookieNames",
          "value": {
            "type": 2,
            "listItem": [
              {"type": 1, "string": "_kbuid"},
              {"type": 1, "string": "_fbp"},
              {"type": 1, "string": "_ga"},
              {"type": 1, "string": "_gcl_aw"}
            ]
          }
        }
      ]
    },
    "clientAnnotations": {
      "isEditedByUser": true
    },
    "isRequired": true
  },
  {
    "instance": {
      "key": {
        "publicId": "set_cookies",
        "versionId": "1"
      },
      "param": [
        {
          "key": "allowedCookies",
          "value": {
            "type": 2,
            "listItem": [
              {
                "type": 3,
                "mapKey": [
                  {"type": 1, "string": "name"},
                  {"type": 1, "string": "domain"},
                  {"type": 1, "string": "path"},
                  {"type": 1, "string": "secure"},
                  {"type": 1, "string": "session"}
                ],
                "mapValue": [
                  {"type": 1, "string": "_kbuid"},
                  {"type": 1, "string": "*"},
                  {"type": 1, "string": "/"},
                  {"type": 1, "string": "secure"},
                  {"type": 1, "string": "any"}
                ]
              }
            ]
          }
        }
      ]
    },
    "clientAnnotations": {
      "isEditedByUser": true
    },
    "isRequired": true
  },
  {
    "instance": {
      "key": {
        "publicId": "logging",
        "versionId": "1"
      },
      "param": [
        {
          "key": "environments",
          "value": {
            "type": 1,
            "string": "debug"
          }
        }
      ]
    },
    "clientAnnotations": {
      "isEditedByUser": true
    },
    "isRequired": true
  }
]


___TESTS___

scenarios:
- name: New visitor sets the cookie
  code: |-
    const eventData = {
      event_name: 'page_view',
      page_location: 'https://www.brand.com/shoes',
      page_referrer: 'https://www.google.com/',
      ip_override: '203.0.113.10',
      user_agent: 'Mozilla/5.0'
    };
    const sent = {};
    let cookieValue = '';
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function() { return []; });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('setCookie', function(name, value) { cookieValue = value; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.url = url;
      sent.options = options;
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      eventNameMode: 'pageview',
      cookieMode: 'server',
      requireAnalyticsConsent: false
    });
    assertApi('generateRandom').wasCalled();
    assertApi('setCookie').wasCalledWith('_kbuid', cookieValue, {
      domain: 'auto',
      path: '/',
      'max-age': 34560000,
      secure: true,
      sameSite: 'lax',
      httpOnly: false
    });
    assertThat(cookieValue).hasLength(36);
    assertThat(cookieValue.charAt(8)).isEqualTo('-');
    assertThat(cookieValue.charAt(13)).isEqualTo('-');
    assertThat(cookieValue.charAt(14)).isEqualTo('4');
    assertThat(cookieValue.charAt(18)).isEqualTo('-');
    assertThat(cookieValue.charAt(23)).isEqualTo('-');
    const variant = cookieValue.charAt(19);
    assertThat(
      variant === '8' || variant === '9' || variant === 'a' || variant === 'b'
    ).isTrue();
    const payload = require('JSON').parse(sent.body);
    assertThat(payload.uid).isEqualTo(cookieValue);
    assertThat(payload.ev).isEqualTo('pageview');
    assertThat(sent.url).isEqualTo('https://tr.kickbite.io/tr');
    assertThat(sent.options.method).isEqualTo('POST');
    assertThat(sent.options.headers['Content-Type']).isEqualTo('application/json');
    assertApi('gtmOnSuccess').wasCalled();
    assertApi('gtmOnFailure').wasNotCalled();
- name: Existing cookie is reused and not overwritten
  code: |-
    const eventData = {
      event_name: 'page_view',
      page_location: 'https://www.brand.com/shoes',
      page_referrer: 'https://www.google.com/',
      ip_override: '203.0.113.10',
      user_agent: 'Mozilla/5.0'
    };
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const sent = {};
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      eventNameMode: 'pageview',
      cookieMode: 'server',
      requireAnalyticsConsent: false
    });
    assertApi('generateRandom').wasNotCalled();
    assertApi('setCookie').wasCalledWith('_kbuid', uid, {
      domain: 'auto',
      path: '/',
      'max-age': 34560000,
      secure: true,
      sameSite: 'lax',
      httpOnly: false
    });
    const payload = require('JSON').parse(sent.body);
    assertThat(payload).isEqualTo({
      ev: 'pageview',
      aid: 'brand',
      mid: '',
      uid: uid,
      u: 'https://www.brand.com/shoes',
      r: 'https://www.google.com/',
      i: 1793702543000,
      f: 1793702543000,
      d: '[{"ip":"631f08140b24b7274d12df3c37a1a80ce5876dafd7007d772e0114fddf88b682","ua":"Mozilla/5.0"}]',
      c: {},
      vv: '1.0'
    });
    assertApi('gtmOnSuccess').wasCalled();
    assertApi('gtmOnFailure').wasNotCalled();
- name: Read-only cookie mode never sets a cookie
  code: |-
    const eventData = {
      event_name: 'page_view',
      page_location: 'https://www.brand.com/shoes',
      page_referrer: 'https://www.google.com/',
      ip_override: '203.0.113.10',
      user_agent: 'Mozilla/5.0'
    };
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const sent = {};
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      cookieMode: 'client',
      requireAnalyticsConsent: false
    });
    assertApi('setCookie').wasNotCalled();
    assertApi('generateRandom').wasNotCalled();
    const payload = require('JSON').parse(sent.body);
    assertThat(payload.uid).isEqualTo(uid);
    assertApi('sendHttpRequest').wasCalled();
    assertApi('gtmOnSuccess').wasCalled();
- name: Read-only mode with no cookie sends nothing
  code: |-
    const eventData = {
        event_name: 'page_view',
        page_location: 'https://www.brand.com/shoes',
        ip_override: '203.0.113.10',
        user_agent: 'Mozilla/5.0'
    };
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function() { return []; });
    runCode({
      appId: 'brand',
      cookieMode: 'client',
      requireAnalyticsConsent: false
    });
    assertApi('setCookie').wasNotCalled();
    assertApi('sendHttpRequest').wasNotCalled();
    assertApi('generateRandom').wasNotCalled();
    assertApi('logToConsole').wasCalledWith(
      'Kickbite Server-Side Tag: Skipped, no _kbuid cookie in read-only mode'
    );
    assertApi('gtmOnSuccess').wasCalled();
    assertApi('gtmOnFailure').wasNotCalled();
- name: Non-listed event is dropped
  code: |-
    const eventData = {
        event_name: 'scroll',
        page_location: 'https://www.brand.com/shoes',
        ip_override: '203.0.113.10',
        user_agent: 'Mozilla/5.0'
    };
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function() { return []; });
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      requireAnalyticsConsent: false
    });
    assertApi('sendHttpRequest').wasNotCalled();
    assertApi('setCookie').wasNotCalled();
    assertApi('gtmOnSuccess').wasCalled();
    assertApi('gtmOnFailure').wasNotCalled();
- name: Purchase sends the order id and net revenue
  code: |-
    const eventData = {
      event_name: 'purchase',
      page_location: 'https://www.brand.com/booking/confirmation',
      page_referrer: 'https://www.google.com/',
      ip_override: '203.0.113.10',
      user_agent: 'Mozilla/5.0',
      transaction_id: 'BK-20261104-5531',
      net_value_wo_shipping: '1849.00',
      value: '9999',
      shipping: '50',
      gclid: 'EAIaIQobChMIyrDh8vu'
    };
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const sent = {};
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      if (name === '_fbp') return ['fb.1.1785842487563.2478498648'];
      if (name === '_ga') return ['GA1.1.1536064294.1788203550'];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      eventNameMode: 'pageview',
      cookieMode: 'server',
      requireAnalyticsConsent: false
    });
    const payload = require('JSON').parse(sent.body);
    assertThat(payload).isEqualTo({
      ev: 'pageview',
      aid: 'brand',
      mid: '',
      uid: uid,
      u: 'https://www.brand.com/booking/confirmation',
      r: 'https://www.google.com/',
      i: 1793702543000,
      f: 1793702543000,
      d: '[{"ip":"631f08140b24b7274d12df3c37a1a80ce5876dafd7007d772e0114fddf88b682","ua":"Mozilla/5.0"}]',
      c: {
        f: 'fb.1.1785842487563.2478498648',
        g: 'GA1.1.1536064294.1788203550',
        g1: 'EAIaIQobChMIyrDh8vu'
      },
      cid: 'BK-20261104-5531',
      cr: '1849.00',
      vv: '1.0'
    });
    assertApi('gtmOnSuccess').wasCalled();
    assertApi('gtmOnFailure').wasNotCalled();
- name: Device field contains the hashed IP, user agent, and customer id
  code: |-
    const eventData = {
      event_name: 'page_view',
      page_location: 'https://www.brand.com/shoes',
      page_referrer: 'https://www.google.com/',
      ip_override: '203.0.113.10',
      user_agent: 'Mozilla/5.0'
    };
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const sent = {};
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      if (name === '_gcl_aw') return ['GCL.1.aw'];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      customerId: 'abc123hashed',
      requireAnalyticsConsent: false
    });
    const payload = require('JSON').parse(sent.body);
    assertThat(payload.d).isString();
    assertThat(require('JSON').parse(payload.d)).isEqualTo([{
      ip: '631f08140b24b7274d12df3c37a1a80ce5876dafd7007d772e0114fddf88b682',
      ua: 'Mozilla/5.0',
      customer_id: 'abc123hashed'
    }]);
    assertThat(payload.c.g2).isEqualTo('GCL.1.aw');
    assertApi('gtmOnSuccess').wasCalled();
- name: Explicit analytics denial sends nothing
  code: |-
    const eventData = {
        event_name: 'page_view',
        page_location: 'https://www.brand.com/shoes',
        page_referrer: 'https://www.google.com/',
        ip_override: '203.0.113.10',
        user_agent: 'Mozilla/5.0',
        'x-ga-gcs': 'G110'
    };
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function() { return []; });
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      requireAnalyticsConsent: true
    });
    eventData['x-ga-gcs'] = undefined;
    eventData.analytics_storage = 'denied';
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      requireAnalyticsConsent: true
    });
    assertApi('setCookie').wasNotCalled();
    assertApi('sendHttpRequest').wasNotCalled();
    assertApi('generateRandom').wasNotCalled();
    assertApi('gtmOnSuccess').wasCalled();
    assertApi('gtmOnFailure').wasNotCalled();
- name: Analytics consent granted sends the event
  code: |-
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const sent = {};
    const eventData = {
        event_name: 'page_view',
        page_location: 'https://www.brand.com/shoes',
        ip_override: '203.0.113.10',
        user_agent: 'Mozilla/5.0',
        'x-ga-gcs': 'G101'
    };
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      requireAnalyticsConsent: true
    });
    assertApi('sendHttpRequest').wasCalled();
    assertApi('setCookie').wasCalled();
    const payload = require('JSON').parse(sent.body);
    assertThat(payload.uid).isEqualTo(uid);
    assertApi('gtmOnSuccess').wasCalled();
    assertApi('gtmOnFailure').wasNotCalled();
- name: Click id object is empty when no client cookies
  code: |-
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const sent = {};
    const eventData = {
        event_name: 'view_item',
        page_location: 'https://www.brand.com/shoes',
        page_referrer: '',
        ip_override: '203.0.113.10',
        user_agent: 'Mozilla/5.0'
    };
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      requireAnalyticsConsent: false
    });
    const payload = require('JSON').parse(sent.body);
    assertThat(payload.c).isEqualTo({});
    assertThat(payload.ev).isEqualTo('pageview');
    assertApi('sendHttpRequest').wasCalled();
- name: Event name setting sends the GA4 event name
  code: |-
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const sent = {};
    const eventData = {
        event_name: 'add_to_cart',
        page_location: 'https://www.brand.com/shoes',
        ip_override: '203.0.113.10',
        user_agent: 'Mozilla/5.0'
    };
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      eventNameMode: 'event_name',
      cookieMode: 'server',
      requireAnalyticsConsent: false
    });
    const payload = require('JSON').parse(sent.body);
    assertThat(payload.ev).isEqualTo('add_to_cart');
    assertApi('gtmOnSuccess').wasCalled();
- name: Cookie domain override is used when set
  code: |-
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const eventData = {
        event_name: 'page_view',
        page_location: 'https://www.gamma.nl/',
        ip_override: '203.0.113.10',
        user_agent: 'Mozilla/5.0'
    };
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function() {
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      cookieDomain: '.gamma.nl',
      requireAnalyticsConsent: false
    });
    assertApi('setCookie').wasCalledWith('_kbuid', uid, {
      domain: '.gamma.nl',
      path: '/',
      'max-age': 34560000,
      secure: true,
      sameSite: 'lax',
      httpOnly: false
    });
    assertApi('gtmOnSuccess').wasCalled();
- name: No consent signal still sends when the check is on
  code: |-
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const eventData = {
      event_name: 'page_view',
      page_location: 'https://www.brand.com/shoes',
      ip_override: '203.0.113.10',
      user_agent: 'Mozilla/5.0'
    };
    const sent = {};
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      requireAnalyticsConsent: true
    });
    assertApi('sendHttpRequest').wasCalled();
    assertApi('setCookie').wasCalled();
    const payload = require('JSON').parse(sent.body);
    assertThat(payload.uid).isEqualTo(uid);
    assertApi('gtmOnFailure').wasNotCalled();
- name: Purchase revenue subtracts shipping when no net value is set
  code: |-
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const eventData = {
      event_name: 'purchase',
      page_location: 'https://www.brand.com/booking/confirmation',
      page_referrer: 'https://www.google.com/',
      ip_override: '203.0.113.10',
      user_agent: 'Mozilla/5.0',
      transaction_id: 'ORD-15',
      value: '199',
      shipping: '15'
    };
    const sent = {};
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      requireAnalyticsConsent: false
    });
    const payload = require('JSON').parse(sent.body);
    assertThat(payload.cid).isEqualTo('ORD-15');
    assertThat(payload.cr).isEqualTo('184');
    assertApi('gtmOnSuccess').wasCalled();
    assertApi('gtmOnFailure').wasNotCalled();
- name: Purchase without revenue fails
  code: |-
    const eventData = {
      event_name: 'purchase',
      page_location: 'https://www.brand.com/booking/confirmation',
      transaction_id: 'ORD-16',
      ip_override: '203.0.113.10',
      user_agent: 'Mozilla/5.0'
    };
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function() { return ['3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613']; });
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      requireAnalyticsConsent: false
    });
    assertApi('sendHttpRequest').wasNotCalled();
    assertApi('setCookie').wasNotCalled();
    assertApi('gtmOnFailure').wasCalled();
    assertApi('gtmOnSuccess').wasNotCalled();
- name: gclid is read from the page URL
  code: |-
    const uid = '3f6c2a9e-8b41-4d7a-9c25-71e0b4d8a613';
    const eventData = {
      event_name: 'page_view',
      page_location: 'https://www.brand.com/shoes?gclid=from-url&utm_source=ads',
      page_referrer: 'https://www.google.com/',
      ip_override: '203.0.113.10',
      user_agent: 'Mozilla/5.0'
    };
    const sent = {};
    mock('getEventData', function(keyPath) {
      const parts = keyPath.split('.');
      let value = eventData;
      for (let i = 0; i < parts.length; i++) {
        if (value === undefined || value === null) return undefined;
        value = value[parts[i]];
      }
      return value;
    });
    mock('getCookieValues', function(name) {
      if (name === '_kbuid') return [uid];
      return [];
    });
    mock('getTimestampMillis', function() { return 1793702543000; });
    mock('sendHttpRequest', function(url, options, body) {
      sent.body = body;
      return {then: function(onSuccess) { onSuccess({statusCode: 200}); }};
    });
    runCode({
      appId: 'brand',
      cookieMode: 'server',
      requireAnalyticsConsent: false
    });
    const payload = require('JSON').parse(sent.body);
    assertThat(payload.c).isEqualTo({g1: 'from-url'});
    assertThat(payload.u).isEqualTo('https://www.brand.com/shoes?gclid=from-url&utm_source=ads');
    assertApi('gtmOnSuccess').wasCalled();


___NOTES___

Created on 9.12.2026

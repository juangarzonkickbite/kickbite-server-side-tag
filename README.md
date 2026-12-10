# Kickbite Server-Side Tag

This tag runs in your server container (Google server-side Tag Manager, TAGGRS, or Stape). It keeps a first-party visitor ID in the `_kbuid` cookie and sends page, product, cart, checkout, and purchase events to Kickbite.

## Add the tag

1. In the server container, open **Templates**, then **Tag Templates**.
2. Import `template.tpl`, or add **Kickbite Server-Side Tag** from the Community Template Gallery once it is listed.
3. Open **Tags**, then **New**, and choose **Kickbite Server-Side Tag**.
4. **App ID**: paste the App ID Kickbite gave you.
5. **Market ID**: leave this empty unless Kickbite gave you one.
6. **Event name**: leave **Always send pageview**. Change it only if Kickbite asks you to send the GA4 event name instead.
7. Save the tag with this trigger:
   - Type: **Custom**
   - Event name matches the regular expression `^(page_view|view_item|view_item_list|add_to_cart|begin_checkout|purchase)$`
   - Client name equals the client that receives your website events. That is usually the GA4 client.

The tag ignores any other event name.

## Consent

**Require analytics consent** is off by default, so every tracked event is sent. Leave it off on an existing install that does not use this check.

Turn it on when the site uses analytics consent. The tag then sets no cookie and sends nothing only when analytics consent is explicitly denied. A hit with no consent signal is still sent. Denial is any one of these:

- `analytics_storage` is `denied` (or the same field under `consent_state`)
- the analytics digit of `gcs` / `x-ga-gcs` is `0` (`G100` and `G110`)
- the consent event field is `denied`, `false`, or `0`

**Consent event field** is empty by default, so only the Google signals above are used. Set it to `analytics_consent` or `kb_consent` to also read that event key. `granted`, `true`, or `1` allows the hit. `denied`, `false`, or `0` blocks it. When the key is absent, the Google signals are used. OneTrust does not set those Google signals, so a cross-domain shop should put its own flag on the event and set this field.

## Purchase revenue

On a purchase, `cr` is the revenue net of shipping.

1. An explicit `net_value_wo_shipping` (else `netValueWoShipping`) wins, including an explicit net of 0. A free order is sent as `0`.
2. Otherwise `value` minus `shipping` when `shipping` is present.
3. Otherwise `value`.

A shipping value that is present but does not parse fails the purchase. `value` minus `shipping` below 0 is sent as `0`. The tag logs `Kickbite Server-Side Tag: Revenue clamped to 0 because value minus shipping was negative` and still sends the order.

Amount rules:

- A number is sent with `makeString` (`1.849` stays `1.849`, `1849.5` stays `1849.5`, `0` stays `0`).
- A string of digits and at most one `.` is a decimal and is sent unchanged. `1.849`, `12.500`, `1.000`, `1849.00`, and `12.50` are not rewritten.
- A string whose only separator is a comma is a decimal comma when the part after the comma is not exactly three digits. `0,99` is `0.99`, `1,5` is `1.5`, `12,50` is `12.5`, and `1849,50` is `1849.5`. A comma followed by exactly three digits is ambiguous, so `1,849`, `12,500`, and `1,000` fail the purchase.
- Thousands are rewritten only when both `.` and `,` are present. The last separator is the decimal mark. `1.849,00` is `1849` and `1,849.00` is `1849`.
- A leading or trailing `EUR` or `€` is removed first, and spaces are removed. `1.849,00 EUR` is `1849` and `1849,00 €` is `1849`. After that strip, a digits-and-dots string is still sent unchanged (`1.849 EUR` is `1.849`).

The order id is the first non-empty value of `transaction_id`, `order_id`, `orderId`, `order_name`, and `orderName`. `transaction_id` wins even when it looks like a checkout token. A checkout-token-shaped value is skipped only on a fallback field (`checkout_id`, `checkoutId`, `checkout_token`, `checkoutToken`) when another fallback value is a real order id. A token-shaped fallback is still used when it is the only id. A checkout token is a UUID, a hex string of 20 or more characters that contains a letter a–f, or a 32-character-or-longer token without hyphens that contains a letter.

The tag fails, and sends nothing, when the purchase has no order id or no revenue.

## Visitor ID

On a normal setup the tag reads `_kbuid` and sends that value, including a value that is not a UUID. An uppercase UUID is lowercased before it is sent. In set-cookie mode the cookie is refreshed with the value that was sent. A non-UUID cookie is replaced only when **Visitor ID event field** holds a valid id. If the cookie is missing and the tag is allowed to set one, it creates a new ID (path `/`, Secure, SameSite=Lax, not HttpOnly). The `max-age` attribute is `34560000` seconds (400 days). Each tracked event refreshes the expiry when the tag is allowed to set the cookie.

Safari and iOS do not keep a script-set cookie for those 400 days. They cap it at 7 days, and at 24 hours when the visitor landed from a link-decorated ad click (a URL carrying a click id). A server-set cookie such as `FPID` is not script-set and can keep the longer lifetime. Use FPID as the visitor id when the shop already sets it.

Leave **Cookie domain** empty. The cookie is then set for the domain of the request that hit the container. Typing a domain does not move the cookie onto a different site. A container on `intergamma.cloud` cannot set a cookie on `gamma.nl` or `karwei.nl`. For that setup, leave the field empty and pass the visitor id on the event.

### When the server cannot set the cookie

Some sites cannot let the server container set a cookie on their domain. Set **Visitor ID cookie** to **Only read a cookie set on the website**.

Set `_kbuid` in the browser yourself (for example in Adobe Launch):

- Value: a new UUIDv4, created only when the cookie is missing
- Path: `/`
- Max-age: `34560000` (the attribute is 400 days; Safari and iOS cap a script-set cookie at 7 days, or 24 hours after a link-decorated ad click)
- Secure: on
- SameSite: `Lax`
- HttpOnly: off
- Domain: the website's root domain

The tag then only reads that cookie. It does not create one and it does not refresh the expiry. An event with no visitor id is not sent. The tag logs `Kickbite Server-Side Tag: Not sent: no valid visitor id` in every environment and ends in success, the same status as before. It fails only when **FPID event field** or **FPID cookie** is filled in and that FPID is invalid and no other id is available.

### Server container on a different domain (e.g. Adobe Launch)

Some shops send events to a server container on another domain. Intergamma does this: the shops are gamma.nl and karwei.nl (acceptance: acceptatie.gamma.nl, www.acceptatie.gamma.nl, acceptatie.karwei.nl, www.acceptatie.karwei.nl, acceptie.karwei.nl, and www.acceptie.karwei.nl) and the server container runs on intergamma.cloud. The browser sends a gamma.nl or karwei.nl cookie only to that shop, so the container never receives `_kbuid`. With **Visitor ID event field** left empty and no FPID configured, read-only mode skips the event, logs `Kickbite Server-Side Tag: Not sent: no valid visitor id`, and ends in success.

The container cannot write a cookie on the shop domain either. Adobe Launch has to set the cookie and put the same value on the event.

1. Add `adobe-launch/kbuid-cookie.js` as an Adobe Launch custom code rule that runs on every page before events are sent. It creates `_kbuid` when the cookie is missing (`_kbuid_acc` on an acceptance host), keeps a valid value and renews the expiry, and replaces an invalid value. The value is a lowercase UUID version 4.
2. On the rule that sends the event to the server container, add the visitor ID to the event payload as `kbuid`, from `window.kbGetVisitorId()`. `x-kb-uid` is the other key the tag accepts. Use the same name in the tag setting below.
3. On the Kickbite tag, set **Visitor ID cookie** to **Only read a cookie set on the website** and **Visitor ID event field** to `kbuid`.

The tag uses the first id that applies. Leave every new field empty on an existing install.

1. **FPID event field** or **FPID cookie**, only when you fill one in. Both are empty by default. For Intergamma set the event field to `fpid` (or `FPID`) and, if the container actually receives the cookie, set the cookie name to `FPID`. The value must look like `FPID2.2...` followed by a generation and a payload. A UUID in that field is ignored. A valid FPID is preferred over `_kbuid`. The tag does not copy an FPID into the `_kbuid` cookie. An invalid FPID and no other id fails the tag.
2. A `_kbuid` cookie. An uppercase UUID is lowercased. Any other non-empty value is sent as it is, unless the event field below has a valid id.
3. **Visitor ID event field** (`kbuid` or `x-kb-uid`) when that value is a UUID version 4. Uppercase is lowercased.

In read-only mode the tag sends the event and leaves cookies unchanged. Leave **Visitor ID event field** and both FPID fields empty on a normal same-domain container. If no id is available, read-only mode sends nothing and ends in success. Set-cookie mode still creates a new `_kbuid` when the cookie is missing.

`_fbp`, `_ga`, and `_gcl_aw` are read from the cookie first. The event is used only when the cookie is missing. **Facebook browser id event field**, **Google Analytics id event field**, and **Google Ads cookie event field** are empty by default. Fill them with `fbp`, `ga`, and `gclaw` so Intergamma's event can supply those values after the cookie. When the `_ga` cookie is missing, `client_id` on the event is used for `c.g`. The previous event keys (`fbp`, `_fbp`, `_ga`, `_gcl_aw`, `client_id`, and the other aliases already read by the tag) are still used when the cookie is absent.

The customer id inside `d` is **Hashed customer ID** when **Customer ID event field** and **Customer ID cookie** are both empty. That is the previous behaviour. For Intergamma, set the event field to `customer_id` and, if the container receives the cookie, the cookie name to `tracking-customerId`. `window.kbGetCustomerId()` reads `tracking-customerId` (change `customerCookieName` in the script if needed). An empty cookie means logged out. On the event, set `customer_id` to `window.kbGetCustomerId()`. An empty string on that event key omits `customer_id` and does not fall through. When the key is absent, the cookie is used, then Hashed customer ID. A customer id from these new fields is sent raw and is not hashed. The backend matches on that raw value. FPID is usually HttpOnly, so the Launch script cannot read it. Put it on the event from a page variable the server rendered, or let the tag read the `FPID` cookie when the request includes it.

The Launch script only acts on hosts in its domain table. gamma.nl and www.gamma.nl use `Domain=.gamma.nl`. karwei.nl and www.karwei.nl use `Domain=.karwei.nl`. Acceptance hosts (`acceptatie.gamma.nl`, `www.acceptatie.gamma.nl`, `acceptatie.karwei.nl`, `www.acceptatie.karwei.nl`, `acceptie.karwei.nl`, and `www.acceptie.karwei.nl`) store a separate cookie, `_kbuid_acc`, so they do not reuse the production `_kbuid` from `.gamma.nl` or `.karwei.nl`. That acceptance cookie is host-only unless you set `acceptanceHostOnly` to false at the top of the file. Any other host logs `Kickbite visitor id: host is not in the domain table, no cookie was set` once and is left unchanged. Cookie attributes are path `/`, max-age `34560000` (the attribute is 400 days; Safari and iOS cap this script-set cookie at 7 days, or 24 hours after a link-decorated ad click), Secure, and SameSite `Lax`. A server-set FPID is the longer-lived visitor id on those browsers.

`requireConsent` is false. That default is unchanged: with the flag off, the script sets the visitor cookie on every page and keeps returning the id if OneTrust groups change. Set `requireConsent` to true and the script writes the cookie only when the OneTrust group is active. It matches a group id inside `OnetrustActiveGroups` or `OptanonActiveGroups` (for example `,C0002,`), not the whole string, so `C0002` does not match `C00020`. You can set `consentGroup` to `C0002` or `,C0002,`. While that group is inactive, `window.kbGetVisitorId()` and `window.kbGetCustomerId()` return an empty string and nothing is written. If the group is removed later on the same page, `OneTrustGroupsUpdated` clears the cached id and deletes the visitor cookie. The group id in the file is `C0002`. That id is a placeholder: confirm it with the customer before turning the flag on.

In Preview on that container, the incoming request has no `_kbuid` cookie. The visitor id is the event's FPID or `kbuid`, and the tag leaves the container's cookies unchanged. Lines for a skipped hit, a denied consent check, a missing page URL, a failed purchase, and an invalid configured FPID are prefixed `Kickbite Server-Side Tag:` and are written in every environment. Routine success lines, including `Visitor cookie set` and `Visitor cookie refreshed`, are written only in Preview. A read-only hit with no visitor id ends in success. The tag fails for a missing page URL, a purchase with no order id or no revenue, a request that is not 2xx, and an FPID that was configured but is invalid when no other id exists. An event outside the tracked list, and a hit skipped because analytics consent was denied, still end as success.

## Behaviour changes

An install that leaves every new field empty keeps the same payloads and the same success or failure status as before, with these exceptions:

- An uppercase UUID in `_kbuid`, or in `kbuid` / `x-kb-uid` when that event field is set, is lowercased. A non-UUID `_kbuid` is still sent. It is ignored only when that event field holds a valid id.
- The `_ga` cookie still wins when it is present. When that cookie is missing, `client_id` on the event is used for `c.g`, as before.
- `value` minus `shipping` below 0 is sent as `0` with a log line. A negative number is not sent.
- An amount that contains a comma, or a trailing or leading `EUR` or `€`, is parsed. A digits-and-dots string such as `1.849` is unchanged. An explicit net of 0 still wins.
- `transaction_id` still wins, including when it is a UUID. A checkout-token-shaped value is skipped only on `checkout_id`, `checkoutId`, `checkout_token`, or `checkoutToken`, and only when another one of those fields is a real order id.
- Failure and skip lines are written outside Preview. Success lines stay in Preview.

The new fields, all empty unless you set them, are **FPID event field**, **FPID cookie**, **Customer ID event field**, **Customer ID cookie**, **Facebook browser id event field**, **Google Analytics id event field**, **Google Ads cookie event field**, and **Consent event field**.

### Fields Intergamma fills in

| Field | Default | Intergamma |
| --- | --- | --- |
| Visitor ID cookie | Set the cookie on the website | Only read a cookie set on the website |
| Visitor ID event field | empty | `kbuid` if Launch still sends the UUID |
| FPID event field | empty | `fpid` |
| FPID cookie | empty | `FPID` only if the container receives that cookie |
| Customer ID event field | empty | `customer_id` |
| Customer ID cookie | empty | `tracking-customerId` only if the container receives that cookie |
| Facebook browser id event field | empty | `fbp` |
| Google Analytics id event field | empty | `ga` |
| Google Ads cookie event field | empty | `gclaw` |
| Consent event field | empty | `analytics_consent`, and turn on Require analytics consent only if Launch sends the flag |
| Cookie domain | empty | leave empty |
| Hashed customer ID | empty | leave empty |

Launch then puts `kbuid` (`window.kbGetVisitorId()`), `customer_id` (`window.kbGetCustomerId()`, empty when logged out, sent raw and not hashed), `fbp`, `ga`, `gclaw`, and a server-rendered `fpid` on the event. `requireConsent` in `adobe-launch/kbuid-cookie.js` stays false until the OneTrust group is confirmed. The group id in the file is `C0002`. That id is a placeholder: confirm it with the customer before turning the flag on. `customerCookieName` defaults to `tracking-customerId`.

## Test in Preview

1. Open **Preview** on the server container.
2. Load a page on the website.
3. Same-domain container: on the first page view the tag sets `_kbuid` and POSTs to `https://tr.kickbite.io/tr`. The response status should be 2xx. Cross-domain container: the tag does not set `_kbuid`. Check that `kbuid` on the event matches the visitor cookie in the browser (`_kbuid` on the shop, `_kbuid_acc` on an acceptance host) and that the POST uses that id.
4. Load a second page. The same visitor ID is sent. On a same-domain container the `_kbuid` cookie value does not change.
5. Complete a test purchase. The request includes the order ID and the revenue net of shipping.
6. If you turned on **Require analytics consent**, deny analytics consent and load another page. The tag sets no cookie and sends nothing. With no consent signal, the event is still sent.

When you go live, remove the Kickbite browser script (u.js) at the same time. Running both gives one visitor two IDs.

Template source: https://github.com/juangarzonkickbite/kickbite-server-side-tag#readme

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

**Consent event field** defaults to `analytics_consent`. `kb_consent` is the other accepted name. `granted`, `true`, or `1` allows the hit even when a Google signal is missing or denied. When the key is absent, the Google signals above are used. OneTrust does not set those Google signals, so a cross-domain shop should put its own flag on the event.

## Purchase revenue

On a purchase, `cr` is the revenue net of shipping. Amounts are parsed before that choice.

An amount is accepted when it is:

- a number, such as `1849` or `1849.5`
- a plain decimal string, such as `1849`, `1849.00`, or `12.50` (optional leading minus, digits, and at most one `.`)
- a thousands form whose groups are exactly three digits: `1.849`, `1.849.000`, and `1,849` (the part before the first separator is 1–3 digits)
- a European decimal: `1849,00` and `12,50` (a comma that is not a thousands group is the decimal separator)
- a mixed form, where the last of `.` and `,` is the decimal separator: `1.849,00` is 1849 and `1,849.00` is 1849

Spaces are removed. A leading `€` or `EUR` is removed. `1.849` is 1849, not 1.849, because it matches the thousands pattern. `12.50` and `1849.00` do not match that pattern, so the dot is a decimal separator.

The parsed amount is chosen in this order:

1. Use `net_value_wo_shipping` (else `netValueWoShipping`) when it parses to a number other than 0.
2. A net amount of 0 does not win when `value` parses to a number other than 0. The tag then uses `value`, minus `shipping` when `shipping` is present.
3. When net is missing or does not parse, use `value` minus `shipping` when `shipping` is present.
4. Otherwise use `value`.
5. `value` minus `shipping` is never negative. When the result is below 0, the tag logs `Kickbite Server-Side Tag: Revenue skipped because value minus shipping was negative` and sends no purchase.
6. A negative amount is not sent. The tag logs `Kickbite Server-Side Tag: Revenue skipped because the amount was negative` and sends no purchase.
7. A result of 0 (a free order, or shipping equal to the value, or a net of 0 with no other value) is sent as `0`.

A plain decimal string that is not a thousands pattern is sent unchanged, so `1849.00` stays `1849.00` and `12.50` stays `12.50`. Every other accepted amount is sent with trailing zeros removed, so `1.849,00` is sent as `1849` and `1849,50` is sent as `1849.5`. A number is sent the same way (`1849.5` stays `1849.5`).

The order id is `transaction_id`, then `order_id`, `orderId`, `order_name`, or `orderName`. A value that looks like a checkout token is skipped when another candidate is a real order id. A checkout token is a UUID, a hex string of 20 or more characters that contains a letter a–f, or a 32-character-or-longer token without hyphens that contains a letter. A numeric order id is not a token. `checkout_id`, `checkoutId`, `checkout_token`, and `checkoutToken` are used only when no real order id was found. A token-shaped value is still sent when it is the only id.

The tag fails, and sends nothing, when the purchase has no order id or no revenue.

## Visitor ID

On a normal setup the tag reads `_kbuid`. The cookie is kept only when it is a lowercase UUID version 4. A malformed `_kbuid` does not beat a valid id from the event or from FPID. If no valid id is available and the tag is allowed to set the cookie, it creates a new ID and sets the cookie (path `/`, Secure, SameSite=Lax, not HttpOnly). The `max-age` attribute is `34560000` seconds (400 days). An ID that is already valid is kept. Each tracked event refreshes the expiry.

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

The tag then only reads that cookie. It does not create one and it does not refresh the expiry. An event with no valid visitor id is not sent. The tag logs `Kickbite Server-Side Tag: Not sent: no valid visitor id` in every environment, not only in Preview, and the tag fails.

### Server container on a different domain (e.g. Adobe Launch)

Some shops send events to a server container on another domain. Intergamma does this: the shops are gamma.nl and karwei.nl (acceptance: acceptatie.gamma.nl, www.acceptatie.gamma.nl, acceptatie.karwei.nl, www.acceptatie.karwei.nl, acceptie.karwei.nl, and www.acceptie.karwei.nl) and the server container runs on intergamma.cloud. The browser sends a gamma.nl or karwei.nl cookie only to that shop, so the container never receives `_kbuid`. With **Visitor ID event field** left empty and no FPID configured, read-only mode skips every event and the tag fails.

The container cannot write a cookie on the shop domain either. Adobe Launch has to set the cookie and put the same value on the event.

1. Add `adobe-launch/kbuid-cookie.js` as an Adobe Launch custom code rule that runs on every page before events are sent. It creates `_kbuid` when the cookie is missing (`_kbuid_acc` on an acceptance host), keeps a valid value and renews the expiry, and replaces an invalid value. The value is a lowercase UUID version 4.
2. On the rule that sends the event to the server container, add the visitor ID to the event payload as `kbuid`, from `window.kbGetVisitorId()`. `x-kb-uid` is the other key the tag accepts. Use the same name in the tag setting below.
3. On the Kickbite tag, set **Visitor ID cookie** to **Only read a cookie set on the website** and **Visitor ID event field** to `kbuid`.

The tag uses the first valid visitor id and ignores the rest:

1. **FPID event field** or **FPID cookie**, when you fill one in. Leave both empty on a normal install. For Intergamma set the event field to `fpid` (or `FPID`) and, if the container actually receives the cookie, set the cookie name to `FPID`. The value must look like `FPID2.2...` followed by a generation and a payload. A UUID in that field is ignored. A valid FPID is preferred over `_kbuid`. The tag does not copy an FPID into the `_kbuid` cookie.
2. A `_kbuid` cookie that is a lowercase UUID version 4.
3. **Visitor ID event field** (`kbuid` or `x-kb-uid`) when that value is a lowercase UUID version 4.

An invalid `_kbuid` cookie does not beat a valid event id. In read-only mode the tag sends the event and leaves cookies unchanged, so it does not write a cookie on the container host. Leave **Visitor ID event field** and both FPID fields empty on a normal same-domain container. Empty keeps the previous behaviour, apart from rejecting a malformed `_kbuid` instead of sending it. If no source is valid, read-only mode sends nothing and the tag fails. Set-cookie mode still creates a new `_kbuid`.

`_fbp`, `_ga`, and `_gcl_aw` also stay on the shop, so `c` is empty unless the event carries them. Put `fbp`, `ga`, and `gclaw` on the event (those are the default field names; the tag also accepts the previous aliases, including `_fbp`, `_ga`, and `_gcl_aw`). The tag reads the event first and falls back to the cookie when the event value is missing. The same is true for the customer id: `window.kbGetCustomerId()` reads `tracking-customerId` (change `customerCookieName` in the script if the cookie has another name). An empty cookie means the visitor is logged out. On the rule that sends the event, set `customer_id` to `window.kbGetCustomerId()`. The tag's **Customer ID event field** defaults to `customer_id`. An empty string is omitted from `d` and does not fall back to a cookie. When the key is absent, the tag reads the `tracking-customerId` cookie, then **Hashed customer ID**. The value is sent as-is and is not hashed. FPID is usually HttpOnly, so the Launch script cannot read it. Put it on the event from a page variable the server rendered, or let the tag read the `FPID` cookie when the request to the container includes it.

The Launch script only acts on hosts in its domain table. gamma.nl and www.gamma.nl use `Domain=.gamma.nl`. karwei.nl and www.karwei.nl use `Domain=.karwei.nl`. Acceptance hosts (`acceptatie.gamma.nl`, `www.acceptatie.gamma.nl`, `acceptatie.karwei.nl`, `www.acceptatie.karwei.nl`, `acceptie.karwei.nl`, and `www.acceptie.karwei.nl`) store a separate cookie, `_kbuid_acc`, so they do not reuse the production `_kbuid` from `.gamma.nl` or `.karwei.nl`. That acceptance cookie is host-only unless you set `acceptanceHostOnly` to false at the top of the file. Any other host logs `Kickbite visitor id: host is not in the domain table, no cookie was set` once and is left unchanged. Cookie attributes are path `/`, max-age `34560000` (the attribute is 400 days; Safari and iOS cap this script-set cookie at 7 days, or 24 hours after a link-decorated ad click), Secure, and SameSite `Lax`. A server-set FPID is the longer-lived visitor id on those browsers.

`requireConsent` is false. That default is unchanged: with the flag off, the script sets the visitor cookie on every page and keeps returning the id if OneTrust groups change. Set `requireConsent` to true and the script writes the cookie only when the OneTrust group is active. It matches a group id inside `OnetrustActiveGroups` or `OptanonActiveGroups` (for example `,C0002,`), not the whole string, so `C0002` does not match `C00020`. You can set `consentGroup` to `C0002` or `,C0002,`. While that group is inactive, `window.kbGetVisitorId()` and `window.kbGetCustomerId()` return an empty string and nothing is written. If the group is removed later on the same page, `OneTrustGroupsUpdated` clears the cached id and deletes the visitor cookie. The group id in the file is `C0002`. That id is a placeholder: confirm it with the customer before turning the flag on.

In Preview on that container, the incoming request has no `_kbuid` cookie. The visitor id is the event's FPID or `kbuid`, and the tag leaves the container's cookies unchanged. A tracked event that cannot be sent because the visitor id, page URL, order id, or revenue is missing or invalid logs a line prefixed `Kickbite Server-Side Tag:` in every environment and fails the tag. An event outside the tracked list, and a hit skipped because analytics consent was denied, still end as success.

## Test in Preview

1. Open **Preview** on the server container.
2. Load a page on the website.
3. Same-domain container: on the first page view the tag sets `_kbuid` and POSTs to `https://tr.kickbite.io/tr`. The response status should be 2xx. Cross-domain container: the tag does not set `_kbuid`. Check that `kbuid` on the event matches the visitor cookie in the browser (`_kbuid` on the shop, `_kbuid_acc` on an acceptance host) and that the POST uses that id.
4. Load a second page. The same visitor ID is sent. On a same-domain container the `_kbuid` cookie value does not change.
5. Complete a test purchase. The request includes the order ID and the revenue net of shipping.
6. If you turned on **Require analytics consent**, deny analytics consent and load another page. The tag sets no cookie and sends nothing. With no consent signal, the event is still sent.

When you go live, remove the Kickbite browser script (u.js) at the same time. Running both gives one visitor two IDs.

Template source: https://github.com/juangarzonkickbite/kickbite-server-side-tag#readme

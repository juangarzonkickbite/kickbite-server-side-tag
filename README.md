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

**Require analytics consent** is off by default, so every tracked event is sent.

Turn it on when the site uses analytics consent. The tag then sets no cookie and sends nothing only when analytics consent is explicitly denied, for example `analytics_storage` is `denied`, or the analytics digit of `gcs` / `x-ga-gcs` is `0` (`G100` and `G110`). A hit with no consent signal is still sent.

## Purchase revenue

On a purchase, `cr` is the revenue net of shipping:

1. `net_value_wo_shipping` when that field is present.
2. Otherwise `value` minus `shipping` when `shipping` is present.
3. Otherwise `value`.

The tag fails, and sends nothing, when the purchase has no order id or no revenue.

## Visitor ID

On a normal setup the tag reads `_kbuid`. If the cookie is missing, the tag creates a new ID and sets the cookie on your website's root domain for 400 days (path `/`, Secure, SameSite=Lax, not HttpOnly). An ID that is already there is kept. Each tracked event refreshes the expiry.

Leave **Cookie domain** empty. Fill it in only when the cookie has to use a specific domain, for example `.gamma.nl`.

### When the server cannot set the cookie

Some sites cannot let the server container set a cookie on their domain. Set **Visitor ID cookie** to **Only read a cookie set on the website**.

Set `_kbuid` in the browser yourself (for example in Adobe Launch):

- Value: a new UUIDv4, created only when the cookie is missing
- Path: `/`
- Max-age: `34560000` (400 days)
- Secure: on
- SameSite: `Lax`
- HttpOnly: off
- Domain: the website's root domain

The tag then only reads that cookie. It does not create one and it does not refresh the expiry. An event with no `_kbuid` cookie is not sent when **Visitor ID event field** is empty. In Preview, the debug log says `Skipped, no _kbuid cookie in read-only mode`.

### Server container on a different domain (e.g. Adobe Launch)

Some shops send events to a server container on another domain. Intergamma does this: the shops are gamma.nl and karwei.nl (acceptance: acceptatie.gamma.nl, acceptatie.karwei.nl, and acceptie.karwei.nl) and the server container runs on intergamma.cloud. The browser sends a gamma.nl or karwei.nl cookie only to that shop, so the container never receives `_kbuid`. With **Visitor ID event field** left empty, read-only mode skips every event.

The container cannot write a cookie on the shop domain either. Adobe Launch has to set the cookie and put the same value on the event.

1. Add `adobe-launch/kbuid-cookie.js` as an Adobe Launch custom code rule that runs on every page before events are sent. It creates `_kbuid` when the cookie is missing (`_kbuid_acc` on an acceptance host), keeps a valid value and renews the expiry, and replaces an invalid value. The value is a lowercase UUID version 4.
2. On the rule that sends the event to the server container, add the visitor ID to the event payload as `kbuid`, from `window.kbGetVisitorId()`. `x-kb-uid` is the other key the tag accepts. Use the same name in the tag setting below.
3. On the Kickbite tag, set **Visitor ID cookie** to **Only read a cookie set on the website** and **Visitor ID event field** to `kbuid`.

The tag still prefers the `_kbuid` request cookie when one is present. When the cookie is missing and the event field holds a lowercase UUID version 4, that value is the visitor ID. In read-only mode the tag sends the event and leaves cookies unchanged, so it does not write a cookie on the container host. Leave **Visitor ID event field** empty on a normal same-domain container. Empty keeps the previous behaviour.

The Launch script only acts on hosts in its domain table. gamma.nl and www.gamma.nl use `Domain=.gamma.nl`. karwei.nl and www.karwei.nl use `Domain=.karwei.nl`. Acceptance hosts (acceptatie.gamma.nl, acceptatie.karwei.nl, acceptie.karwei.nl) store a separate cookie, `_kbuid_acc`, so they do not reuse the production `_kbuid` from `.gamma.nl` or `.karwei.nl`. That acceptance cookie is host-only unless you set `acceptanceHostOnly` to false at the top of the file. Any other host is left unchanged. Cookie attributes are path `/`, max-age `34560000` (400 days), Secure, and SameSite `Lax`.

`requireConsent` is false. With the flag off, the script sets the visitor cookie on every page. Set `requireConsent` to true and the script writes the cookie only when the OneTrust group is active. While that group is inactive, `window.kbGetVisitorId()` returns an empty string and nothing is written. The group id in the file is `C0002`. That id is a placeholder: confirm it with the customer before turning the flag on.

In Preview on that container, the incoming request has no `_kbuid` cookie. The visitor id is the event's `kbuid`, and the tag leaves the container's cookies unchanged.

## Test in Preview

1. Open **Preview** on the server container.
2. Load a page on the website.
3. Same-domain container: on the first page view the tag sets `_kbuid` and POSTs to `https://tr.kickbite.io/tr`. The response status should be 2xx. Cross-domain container: the tag does not set `_kbuid`. Check that `kbuid` on the event matches the visitor cookie in the browser (`_kbuid` on the shop, `_kbuid_acc` on an acceptance host) and that the POST uses that id.
4. Load a second page. The same visitor ID is sent. On a same-domain container the `_kbuid` cookie value does not change.
5. Complete a test purchase. The request includes the order ID and the revenue net of shipping.
6. If you turned on **Require analytics consent**, deny analytics consent and load another page. The tag sets no cookie and sends nothing. With no consent signal, the event is still sent.

When you go live, remove the Kickbite browser script (u.js) at the same time. Running both gives one visitor two IDs.

Template source: https://github.com/juangarzonkickbite/kickbite-server-side-tag#readme

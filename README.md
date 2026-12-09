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

**Require analytics consent** is on by default. While it is on, the tag sets no cookie and sends nothing unless analytics consent is granted. Your web container must forward that consent (Google Consent Mode, or an `analytics_storage` value on the event).

If the site does not use analytics consent, uncheck the box.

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

The tag then only reads that cookie. It does not create one and it does not refresh the expiry. An event with no `_kbuid` cookie is not sent.

## Test in Preview

1. Open **Preview** on the server container.
2. Load a page on the website.
3. On the first page view, the tag should set `_kbuid` and POST to `https://tr.kickbite.io/tr`. The response status should be 2xx.
4. Load a second page. The same visitor ID is sent. The cookie value does not change.
5. Complete a test purchase. The request includes the order ID and the revenue net of shipping.
6. If you require analytics consent, refuse it and load another page. The tag sets no cookie and sends nothing.

When you go live, remove the Kickbite browser script (u.js) at the same time. Running both gives one visitor two IDs.

# Accounts and keys

Keys go in one place: Amplify → the app → **Environment variables**, with **Secret** ticked.

- Services show a key **once**. Paste it straight into Amplify, never into code or a chat.
- **A new or changed key only works after the next deploy.**

| Key | For | Needed? |
|---|---|---|
| `GSQUARE_RAZORPAY_KEY_ID`, `GSQUARE_RAZORPAY_KEY_SECRET`, `GSQUARE_RAZORPAY_WEBHOOK_SECRET` | payments | yes |
| `MRKT_SES_ACCESS_KEY_ID`, `MRKT_SES_SECRET_ACCESS_KEY` | order emails and customers' login codes | yes |
| `GSQUARE_SITE_URL` | links in emails: `https://gsquarehomedecor.com` | once the domain is moved |
| `GSQUARE_ORDER_BCC` | a copy of every order email to the shop (commas between several) | optional |
| `GSQUARE_EMAIL_FROM` | another sender than `G Square Home Decor <noreply@mrktlogistic.com>` | optional |
| `MRKT_SES_REGION` | if the SES sender isn't in Mumbai (`ap-south-1`) | optional |
| `META_CATALOG_ID`, `META_CATALOG_TOKEN` | the Facebook and Instagram catalogue | optional |

Amplify sets these itself. Never add them: `AMPLIFY_…`, `BUCKET_NAME`, `BUCKET_REGION`.

## Razorpay (G Square's own account)

1. Ask for **international payments** to be switched on. Without it, US dollar payments are refused.
2. **Account & Settings → API Keys**: make **test** keys first.
3. **Account & Settings → Webhooks → Add New Webhook**:
   - URL: `https://<site>/api/razorpay-webhook`
   - Secret: any long random text, the same as `GSQUARE_RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured` and `order.paid`
4. **Account & Settings → Payment Capture**: automatic. Otherwise money is only held, not collected.
5. To open: swap in **live** keys, and add the webhook again in live mode.

Refunds are made in Razorpay; then mark the order Refunded in the admin.

## Order emails (Amazon SES)

Customers get an email when they've paid, and one with the tracking when it ships. Replies go to the email in
admin → Store details.

- **One key for every MRKT store**, from the IAM user `mrkt-ses-api`. Use that same key; never make one just for
  this store.
- To send from the shop's own address, verify gsquarehomedecor.com in SES first, then set `GSQUARE_EMAIL_FROM`.

## Meta (optional)

**Catalogue:** Meta Business Settings → **Users → System users** → assign the shop's catalogue with full control
(its id is `META_CATALOG_ID`) → **Generate token**, never expiring, with **catalog_management**
(`META_CATALOG_TOKEN`). Deploy, then admin → Products → **Send them all now**. A light with no price isn't sent.

**Pixel:** put its id in `src/layouts/Site.astro` → `PIXEL`, and push. If you use it, say so on the privacy page.

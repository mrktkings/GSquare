# Going live on AWS Amplify

Do these in order. gsquarehomedecor.com keeps showing the old site until step 8. Below, `https://<site>` means
the address Amplify gives you, and `https://gsquarehomedecor.com` after step 8.

## 1. Put the code on GitHub

Make a **private** repo and push this folder to its `main` branch.

## 2. Create the app

AWS console → choose the region (US East, N. Virginia is closest to the customers; use the same one in every
step) → Amplify → create app → **Deploy from GitHub**:

| Field | Value |
|---|---|
| Branch | `main` |
| App name | `g-square` |
| **Add a database and authentication** | **ticked** (the shop can't sell without it) |

Leave the rest as it finds it, and press **Create and deploy**. This makes the database, adds the products and
builds the site.

Use the **Pro** plan for the real shop. On the free plan the database is switched off after a quiet week, and
the shop stops selling until someone turns it on.

## 3. Photo storage

For photos added in the admin and sent by customers.

1. S3 → **Create bucket**, any name, same region. Keep **Block all public access** on.
2. Amplify → **Integrations → Add → Amazon S3** → that bucket → **Connect to app** → `g-square` → `production`.

It starts working on the next deploy (step 5).

## 4. The admin's login

Two parts: make the login, then make it an admin. Use the same email in both.

**Make the login** in **AWS CloudShell** (the `>_` icon at the top of the AWS console), in the same region. Change
the email; it asks for a password of 10 characters or more without showing it.

```bash
EMAIL=you@example.com
read -s -p "Password: " PASSWORD; echo; printf %s "$PASSWORD" | aws amplifygen3 backend user create --app g-square --env production --email "$EMAIL" --email-verified
```

If CloudShell doesn't know `amplifygen3`, update its AWS CLI first (AWS's page "Install or update the AWS CLI", Linux).

**Make it an admin** in Amplify → `g-square` → **SQL Editor**, with `production` chosen at the top. Change the
email and press **Run**:

```sql
insert into public.admins (user_id)
select id from auth."user" where email = 'you@example.com'
on conflict do nothing
returning user_id;
```

It should show one row. No row means the email doesn't match a login, or it's already an admin. Then log in at
`https://<site>/admin`, or reload the page if it says "No access".

Don't use `aws amplifygen3 db query` in CloudShell for this: it downloads a large tool first and runs out of space.

**To remove someone**, run this in the SQL Editor:

```sql
delete from public.admins
where user_id = (select id from auth."user" where email = 'you@example.com');
```

Then, in CloudShell: `aws amplifygen3 backend user delete --app g-square --env production --email you@example.com`.

## 5. Keys

Add the keys from [keys.md](keys.md), starting with Razorpay's **test** keys, then **deploy again**: keys and
photo storage only work after the next deploy.

## 6. Fill in the shop

Go through [before-you-open.md](before-you-open.md).

## 7. Test on Amplify's address

- [ ] Log in at `/admin`, on a computer and on a phone
- [ ] Add a product with a photo, see it in the shop, then delete it
- [ ] Pay with a Razorpay test card → the order is under **To ship**, and the confirmation email arrives
- [ ] Pay again, but close the tab right after paying → the order still turns up as paid
- [ ] **View your order** in the email opens the order
- [ ] Log in as a customer with the email you ordered with → the code arrives, and the order is in your account
- [ ] Ship it with a tracking number → the shipped email arrives, and its link works
- [ ] Send a question, a price request and a custom project with photos → all three are in Messages, and the photos open
- [ ] Type GS20 at checkout → the total drops by the right amount
- [ ] Switch a sale on, look at the shop, switch it off

If something fails, Amplify → the app → **Logs** says why.

## 8. Move the domain

This replaces the old site. The domain's settings and the support@ mailbox are both at Hostinger.

1. Razorpay: swap in the **live** keys and add the webhook again in live mode. Add `GSQUARE_SITE_URL` =
   `https://gsquarehomedecor.com`.
2. Save what you need from the old site, above all its orders.
3. Hostinger → the domain → **DNS**: write down every **MX**, **TXT** and **CNAME** record. They carry the
   support@ email.
4. Amplify → the app → **Domains → Add custom domain** → `gsquarehomedecor.com` → **Amplify managed** → connect
   it to `production`, with www.
5. Route 53 → **Hosted zones** → `gsquarehomedecor.com` → add the records from 3, except any CNAME for `www`.
   **Do this before 6**, or support@ stops getting email.
6. Hostinger → the domain → **Nameservers** → the ones Amplify shows. It can take a few hours.
7. When Amplify says the domain is active, change the Razorpay webhook to
   `https://gsquarehomedecor.com/api/razorpay-webhook` and deploy again.
8. Send an email to support@ and check it arrives. Place one real order, then refund it in Razorpay.

Links to the old site's products and pages go to the matching new ones. Keep the Hostinger plan: the mailbox is there.

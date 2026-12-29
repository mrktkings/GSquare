# G Square Home Decor store guide

The new gsquarehomedecor.com: a shop, a checkout and an admin, all on AWS Amplify.

| File | What's in it |
|---|---|
| [before-you-open.md](before-you-open.md) | **Start here.** What only the shop can decide or fill in |
| [going-live.md](going-live.md) | Putting it on AWS and moving the domain, step by step |
| [keys.md](keys.md) | Payments, emails and Meta: the accounts and their keys |

## Try it on your computer

1. In this folder, run `npm install` once, then `npm run dev`.
2. Open http://localhost:4321. The admin is at http://localhost:4321/admin; its login shows where you ran the command.

It has made-up prices, orders and messages, and nothing you do there reaches anyone. Payments are pretend, and
emails are saved in `.local/emails` instead of sent. `npm run dev -- --fresh` puts the made-up data back.

## What the shop does

- 12 brass designs in 22 glasses: shoppers pick the light, then its glass, and the photos follow.
- Home, shop with filters, rooms, glass library, size guide, custom projects, wishlist, order tracking.
- "See it in your room": shoppers try a light on a photo of their own wall or ceiling.
- Checkout for US addresses, paid by card through Razorpay. No account needed.
- Customer login with a code sent by email, no password: their orders and tracking, saved address and wishlist.
- A light with no price shows "Price on request" and collects requests instead.

## What the admin does

| Page | For |
|---|---|
| Overview | What needs doing today, sales, best sellers, low stock |
| Orders | Ship an order and email the tracking, print a packing slip, note a refund |
| Products | Prices, photos, stock, what's in the shop and on the home page |
| Glass library | Each glass, its swatch and description |
| Customers | Who bought what, who has a login, and the email list |
| Messages | Questions, price requests and custom projects with their photos |
| Offers | The bar at the top, the sale, discount codes, the shipping price |
| Store details | Email, phone, WhatsApp, hours, social pages |

Changes show in the shop as soon as you save.

- **Refunds** are made in Razorpay. The admin only notes them.
- **Shipping** is booked with your carrier. Type the tracking number in the order and the customer gets it by email.
- **Stock** left empty means made to order: it never sells out.
- The four categories (chandeliers, wall sconces, pendant lights, outdoor lighting) are fixed. A new one is a
  small change in `src/data/catalog.js`.

## Names

| Thing | Name |
|---|---|
| Domain | gsquarehomedecor.com |
| Amplify app | `g-square` |
| Keys | start with `GSQUARE_`, except the shared `MRKT_SES_` ones and `META_CATALOG_` |
| Order code | `GSQ` (the first order is GSQ-1001) |

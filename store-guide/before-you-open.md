# Before you open

What only the shop can decide or fill in. The first part has to be done before opening.

## Must be done

- [ ] **Prices for the 12 designs.** They go live without one, as "Price on request", and nobody can buy them
      until you type a price: admin → Products. (The prices on your computer's copy are made up.)
- [ ] **Read the policies**: shipping, returns, privacy and terms. They're drafts based on the old site. The
      returns page gives no number of days, because the old site didn't: add your rule. They're in `src/data/policies.js`.
- [ ] **Code GS20.** The old site announced it without saying how much it takes off, so 20% is a guess. Check it
      in admin → Offers.
- [ ] **Ask Razorpay to switch on international payments.** The shop charges US dollars, and a normal Razorpay
      account only takes rupees until they approve it. It can take a while, so ask early.

## Check these

- [ ] **Names of the designs and glasses.** The photos came without names, so names like Lata Chandelier and
      Amber Chevron were made up for this site. Change them in admin → Products and Glass library.
- [ ] **Sizes and bulbs.** No sizes were available, so product pages show none. Add width, height and bulb type
      in admin → Products → Details. Shoppers will ask.
- [ ] **Sizes in "See it in your room".** They're estimates from the photos, and the page says "approximate". Send
      the real heights to your developer (`src/data/lamp-sizes.json`, then run `scripts/models.py` to rebuild the
      3D models).
- [ ] **How the lights are made**: read the About and Craftsmanship pages and correct anything that isn't how you
      work.
- [ ] **Safety listing.** US buyers and electricians often ask for a UL or ETL listing. The site doesn't mention
      one, or a warranty. If you have them, add them: they help sales.
- [ ] **Stock.** Every light counts as made to order until you type a number.
- [ ] **Phone, WhatsApp and social pages**: admin → Store details. Empty ones aren't shown.

## Good to know

- The eight products from the old site (such as Aurelia and Nocturne) are kept, but hidden: admin → Products → Hidden.
  Their photos are the old site's.
- Orders from the old site aren't copied. Export them before closing it.

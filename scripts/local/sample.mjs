// Made-up data for trying the shop and admin on your own computer. None of it is part of the
// live site: the names, orders and prices below only ever reach the local database.

// The admin login for the local site only. The live site's logins are made in AWS
// (store-guide/going-live.md).
export const LOCAL_ADMIN = { email: 'admin@example.com', name: 'Local admin', password: 'local-brass-lamp' }

// Sample prices in cents, close to similar pieces on the previous website.
const PRICES = {
  'lata-chandelier': 485000,
  'jali-sconce': 89500,
  'padma-sconce': 82500,
  'lata-sconce': 94500,
  'patra-double-sconce': 147500,
  'jali-candle-sconce': 98500,
  'hansa-double-sconce': 142500,
  'patra-sconce': 84500,
  'hansa-sconce': 82500,
  'jali-double-sconce': 159500,
  'mandala-double-sconce': 139500,
  'padma-double-sconce': 134500,
}

const PEOPLE = [
  ['Dana Whitfield', 'dana@example.com', '(555) 010-0142', '18 Alder Street', '', 'Portland', 'OR', '97205'],
  ['Marcus Bell', 'marcus@example.com', '(555) 010-0177', '402 Prospect Avenue', 'Unit 6', 'Brooklyn', 'NY', '11215'],
  ['Priya Raman', 'priya@example.com', '(555) 010-0119', '77 Lakeview Drive', '', 'Austin', 'TX', '78703'],
  ['Ellen Fischer', 'ellen@example.com', '(555) 010-0163', '9 Harbor Lane', '', 'Charleston', 'SC', '29401'],
  ['Tom Okafor', 'tom@example.com', '(555) 010-0128', '1510 Birch Road', '', 'Madison', 'WI', '53703'],
  ['Studio Marlow', 'projects@example.com', '(555) 010-0190', '260 Mercer Street', 'Floor 3', 'Chicago', 'IL', '60607'],
]

// Days ago, person, [product, option number, quantity]…, status.
const ORDERS = [
  [0, 0, [['lata-chandelier', 1, 1]], 'paid'],
  [1, 1, [['jali-sconce', 0, 2]], 'paid'],
  [2, 2, [['patra-double-sconce', 1, 1]], 'paid'],
  [4, 3, [['lata-sconce', 1, 2]], 'shipped'],
  [6, 5, [['hansa-double-sconce', 0, 4]], 'shipped'],
  [8, 4, [['padma-sconce', 0, 1]], 'delivered'],
  [11, 0, [['jali-candle-sconce', 0, 2]], 'delivered'],
  [13, 2, [['mandala-double-sconce', 0, 1]], 'cancelled'],
  [15, 1, [['lata-chandelier', 0, 1], ['lata-sconce', 3, 2]], 'delivered'],
  [19, 3, [['jali-sconce', 4, 1]], 'delivered'],
  [23, 5, [['jali-double-sconce', 0, 2]], 'delivered'],
  [27, 4, [['hansa-sconce', 1, 2]], 'refunded'],
  [33, 2, [['patra-sconce', 0, 2]], 'delivered'],
  [38, 0, [['padma-double-sconce', 0, 1]], 'delivered'],
  [44, 5, [['lata-chandelier', 2, 1]], 'delivered'],
  [52, 1, [['patra-sconce', 1, 1]], 'delivered'],
  [66, 3, [['padma-sconce', 4, 2]], 'delivered'],
  [79, 4, [['jali-sconce', 1, 2]], 'delivered'],
]

const MESSAGES = [
  [0, 1, 'quote', 'Could you quote the Lata Chandelier in Flower Mosaic, with a longer chain for a 12 ft ceiling?', [], false],
  [1, 5, 'project', 'Eleven sconces for a boutique hotel corridor. We like the Padma in smoke glass but need it 2 inches shallower.', [['Room', 'Hotel corridor'], ['How many', '11'], ['Finish', 'Antique brass'], ['Needed by', 'April'], ['Company', 'Studio Marlow']], false],
  [3, 3, 'general', 'Does the amber chevron glass look the same shade in daylight?', [], true],
  [9, 4, 'order', 'My sconce arrived in perfect condition. Which bulb do you recommend?', [], true],
]

export async function fillWithSamples(db, addAdmin) {
  await addAdmin(LOCAL_ADMIN)
  for (const [slug, price] of Object.entries(PRICES)) {
    await db.query('update public.products set price = $1 where slug = $2', [price, slug])
  }
  // A few counted options, so low stock and sold out can be seen.
  await db.exec(`
    update public.product_variants set stock = 6 where product_id = 1;
    update public.product_variants set stock = 2 where product_id = 1 and glass = 'silver-flower-mosaic';
    update public.product_variants set stock = 0 where product_id = 2 and glass = 'rose-lantern';
    update public.product_variants set stock = 1 where product_id = 6 and glass = 'clear-diamond-cut' or product_id = 7 and glass = 'citron-mosaic';
    update public.settings set announcement = 'Launch sale: use code GS20 at checkout', announcement_link = '/shop';
    insert into public.promo_codes (code, amount, min_subtotal) values ('WELCOME50', 5000, 50000);`)

  for (const [ago, who, lines, status] of [...ORDERS].reverse()) {
    const [name, email, phone, line1, line2, city, state, zip] = PEOPLE[who]
    const cart = []
    for (const [slug, option, qty] of lines) {
      const { rows } = await db.query(
        'select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.slug = $1 order by v.position offset $2 limit 1', [slug, option])
      cart.push({ variantId: rows[0].id, qty })
    }
    const { rows } = await db.query('select (public.place_order($1, $2::text::jsonb, $3::text::jsonb, $4)).id', [
      email, JSON.stringify(cart), JSON.stringify({ name, phone, line1, line2, city, state, zip }), ago % 5 === 1 ? 'GS20' : null])
    const id = rows[0].id
    await db.query('select public.mark_order_paid($1, $2)', [id, 'pay_sample'])
    await db.query(`update public.orders set created_at = now() - $2 * interval '1 day' - interval '2 hours', paid_at = now() - $2 * interval '1 day' - interval '2 hours', status = $3 where id = $1`, [id, ago, status])
    if (status === 'shipped' || status === 'delivered') {
      await db.query(`update public.orders set carrier = 'UPS', tracking = '1Z999AA10123456784', emails_sent = '{confirmed,shipped}',
        tracking_url = 'https://www.ups.com/track?tracknum=1Z999AA10123456784', expected_delivery = (now() - ($2 - 6) * interval '1 day')::date where id = $1`, [id, ago])
    }
  }
  for (const [ago, who, topic, message, details, read] of MESSAGES) {
    await db.query(`insert into public.messages (name, email, phone, topic, message, details, read, created_at)
      values ($1, $2, $3, $4, $5, $6::text::jsonb, $7, now() - $8 * interval '1 day' - interval '40 minutes')`,
      [PEOPLE[who][0], PEOPLE[who][1], PEOPLE[who][2], topic, message, JSON.stringify(details), read, ago])
  }
  await db.exec(`insert into public.subscribers (email, created_at) values
    ('dana@example.com', now() - interval '3 days'), ('reader@example.com', now() - interval '9 days'), ('priya@example.com', now() - interval '21 days')`)
}

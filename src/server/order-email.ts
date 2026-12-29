// The emails about an order: confirmed, and shipped. email.ts sends them. This only turns an order
// into a subject, HTML and text.
import { addressLines, formatDate, usd } from '../lib/format.js'

export type Kind = 'confirmed' | 'shipped'
export type Store = { store_email: string; phone: string }
export type OrderItem = { title: string; option: string | null; image: string | null; price: number; qty: number }
export type Order = {
  id: string
  number: number
  email: string
  subtotal: number
  promo_code: string | null
  discount: number
  shipping: number
  total: number
  address: { name: string; phone: string; line1: string; line2: string; city: string; state: string; zip: string }
  carrier: string | null
  tracking: string | null
  tracking_url: string | null
  expected_delivery: string | null
  paid_at: string | null
  created_at: string
  order_items: OrderItem[]
}

export const SERIF = `Georgia,'Times New Roman',serif`
export const SANS = `-apple-system,'Segoe UI',Helvetica,Arial,sans-serif`
export const PINE = '#12201a'
export const INK = '#17211c'
export const SOFT = '#56625b'
export const PLASTER = '#ecede7'
const LINE = '#dcdfd7'
const BRASS = '#7e5a1b'

export const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

// Some email apps can't show WebP, so photos go out as their JPEG copy.
const photo = (site: string, src: string | null) => (src ? new URL(src.replace(/\.webp$/, '.jpg'), site).href : '')

const itemRow = (site: string, item: OrderItem) => `
<tr>
  <td width="84" valign="top" style="padding:0 0 16px;width:84px;">
    <img src="${esc(photo(site, item.image))}" width="84" height="84" alt="" style="display:block;border:0;width:84px;height:84px;object-fit:cover;background:${PLASTER};">
  </td>
  <td valign="top" style="padding:4px 12px 16px 16px;font-family:${SANS};">
    <div style="font-size:15px;line-height:21px;color:${INK};font-weight:600;">${esc(item.title)}</div>
    <div style="margin-top:3px;font-size:13px;line-height:19px;color:${SOFT};">${item.option ? `${esc(item.option)}<br>` : ''}Quantity ${item.qty}</div>
  </td>
  <td valign="top" align="right" style="padding:4px 0 16px;font-family:${SANS};font-size:15px;line-height:21px;color:${INK};white-space:nowrap;">${usd(item.price * item.qty)}</td>
</tr>`

const totalRow = (label: string, value: string, strong = false) => `
<tr>
  <td style="padding:${strong ? '12px 0 0' : '3px 0'};font-family:${SANS};font-size:${strong ? 16 : 14}px;line-height:22px;color:${strong ? INK : SOFT};${strong ? 'font-weight:600;' : ''}">${label}</td>
  <td align="right" style="padding:${strong ? '12px 0 0' : '3px 0'};font-family:${SANS};font-size:${strong ? 16 : 14}px;line-height:22px;color:${INK};white-space:nowrap;${strong ? 'font-weight:600;' : ''}">${value}</td>
</tr>`

const button = (href: string, label: string) => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${PINE}" style="background:${PINE};">
  <a href="${esc(href)}" style="display:inline-block;padding:14px 28px;font-family:${SANS};font-size:15px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;">${label}</a>
</td></tr></table>`

export function orderEmail(kind: Kind, order: Order, store: Store, site: string) {
  const code = `GSQ-${order.number}`
  const first = order.address.name.trim().split(/\s+/)[0]
  const link = `${site}/orders/${order.id}`
  const shipped = kind === 'shipped'
  const subject = shipped ? `Your G Square order ${code} has shipped` : `Your G Square order ${code} is confirmed`
  const heading = shipped ? 'Your order is on its way' : `Thank you, ${first}`
  const by = [order.carrier && order.carrier !== 'Other' ? `with ${order.carrier}` : '', order.expected_delivery ? `and should arrive by ${formatDate(order.expected_delivery)}` : ''].filter(Boolean).join(' ')
  const intro = shipped
    ? `Order ${code} has left us${by ? ` ${by}` : ''}.`
    : `Your payment is in and order ${code} is confirmed. We’ll email you again when it ships.`
  const arrival = 'When the box arrives, please check it before the driver leaves. If it’s damaged, write that on the delivery receipt and take photos.'
  const totals: [string, string][] = [
    ['Subtotal', usd(order.subtotal)],
    ...(order.discount ? [[`Code ${order.promo_code}`, `−${usd(order.discount)}`] as [string, string]] : []),
    ['Shipping', order.shipping ? usd(order.shipping) : 'Free'],
  ]
  const address = addressLines(order.address)

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${PLASTER};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PLASTER}"><tr><td align="center" style="padding:28px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:580px;background:#ffffff;">
    <tr><td bgcolor="${PINE}" align="center" style="background:${PINE};padding:24px;">
      <a href="${esc(site)}"><img src="${esc(site)}/media/brand/logo.png" width="146" height="56" alt="G Square Home Decor" style="display:block;border:0;color:#ffffff;font-family:${SERIF};font-size:18px;"></a>
    </td></tr>
    <tr><td style="padding:36px 28px 0;">
      <h1 style="margin:0;font-family:${SERIF};font-size:28px;line-height:34px;font-weight:400;color:${INK};">${esc(heading)}</h1>
      <p style="margin:12px 0 24px;font-family:${SANS};font-size:15px;line-height:23px;color:${SOFT};">${esc(intro)}</p>
      ${shipped && order.tracking_url ? button(order.tracking_url, 'Track the delivery') : button(link, 'View your order')}
      ${shipped && order.tracking ? `<p style="margin:16px 0 0;font-family:${SANS};font-size:14px;line-height:21px;color:${SOFT};">Tracking number: <span style="color:${INK};">${esc(order.tracking)}</span><br><a href="${esc(link)}" style="color:${BRASS};">View your order</a></p>` : ''}
    </td></tr>
    <tr><td style="padding:32px 28px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${order.order_items.map((i) => itemRow(site, i)).join('')}</table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${LINE};padding-top:10px;">${totals.map(([a, b]) => totalRow(esc(a), b)).join('')}${totalRow('Total paid', usd(order.total), true)}</table>
    </td></tr>
    <tr><td style="padding:28px 28px 36px;font-family:${SANS};font-size:14px;line-height:22px;color:${SOFT};">
      <div style="border-top:1px solid ${LINE};padding-top:20px;color:${INK};"><strong>Delivering to</strong><br>${address.map(esc).join('<br>')}</div>
      <p style="margin:20px 0 0;">${shipped ? arrival : ''}</p>
      <p style="margin:12px 0 0;">Questions? Reply to this email${store.phone ? ` or call ${esc(store.phone)}` : ''}.</p>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`

  const text = [
    `${heading}.`,
    intro,
    ...(shipped && order.tracking ? [`Tracking number: ${order.tracking}`, order.tracking_url ?? ''] : []),
    '',
    ...order.order_items.map((i) => `${i.title}${i.option ? `, ${i.option}` : ''} x ${i.qty}: ${usd(i.price * i.qty)}`),
    '',
    ...totals.map(([a, b]) => `${a}: ${b}`),
    `Total paid: ${usd(order.total)}`,
    '',
    'Delivering to:',
    ...address,
    '',
    ...(shipped ? [arrival, ''] : []),
    `View your order: ${link}`,
    `Questions? Reply to this email${store.phone ? ` or call ${store.phone}` : ''}.`,
  ].join('\n')
  return { subject, html, text }
}

// G Square's own emails (order confirmed, order shipped, login code), sent through Amazon SES's HTTPS API.
// Setup and keys: store-guide/keys.md.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AwsClient } from 'aws4fetch'
import { db } from './db.ts'
import { env, optional, site } from './env.ts'
import { type Kind, type Order, orderEmail, type Store } from './order-email.ts'

type Email = { to: string; bcc: string[]; replyTo: string; subject: string; html: string; text: string }

// The Amazon SES key every MRKT site shares (the MRKT_SES_ keys). The sender is G Square's own.
const FROM = () => optional('GSQUARE_EMAIL_FROM') || 'G Square Home Decor <noreply@mrktlogistic.com>'

export async function send(mail: Email) {
  // On your own computer the email is saved as a page to look at, not sent.
  if (import.meta.env.DEV && optional('GSQUARE_LOCAL_FOLDER')) {
    const folder = join(optional('GSQUARE_LOCAL_FOLDER'), 'emails')
    await mkdir(folder, { recursive: true })
    const file = join(folder, `${mail.subject.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.html`)
    await writeFile(file, mail.html)
    return console.log(`Email for ${mail.to} saved in ${file}`)
  }
  const region = optional('MRKT_SES_REGION') || 'ap-south-1'
  const aws = new AwsClient({
    accessKeyId: env('MRKT_SES_ACCESS_KEY_ID'),
    secretAccessKey: env('MRKT_SES_SECRET_ACCESS_KEY'),
    service: 'ses',
    region,
    retries: 2,
  })
  const res = await aws.fetch(`https://email.${region}.amazonaws.com/v2/email/outbound-emails`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      FromEmailAddress: FROM(),
      Destination: { ToAddresses: [mail.to], BccAddresses: mail.bcc },
      // Replies reach the shop, not the no-reply sender.
      ReplyToAddresses: [mail.replyTo],
      Content: {
        Simple: {
          Subject: { Data: mail.subject, Charset: 'UTF-8' },
          Body: { Html: { Data: mail.html, Charset: 'UTF-8' }, Text: { Data: mail.text, Charset: 'UTF-8' } },
        },
      },
    }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`SES refused the email (${res.status}): ${await res.text()}`)
}

// Emails the customer about their order and notes it on the order, so the admin sees what went out
// or why it didn't. Throws if it didn't.
export async function emailOrder(orderId: string, kind: Kind) {
  try {
    const [{ data, error }, { data: settings }] = await Promise.all([
      db().from('orders').select('*, order_items(title, option, image, price, qty)').eq('id', orderId).order('id', { referencedTable: 'order_items' }).single(),
      db().from('settings').select('store_email, phone').single(),
    ])
    if (error) throw error
    const order = data as unknown as Order & { emails_sent: string[] }
    const store = (settings ?? { store_email: 'support@gsquarehomedecor.com', phone: '' }) as Store
    // Optional: the shop's own address(es), comma separated, to get a copy of every order.
    const bcc = kind === 'confirmed' ? optional('GSQUARE_ORDER_BCC').split(',').map((s) => s.trim()).filter(Boolean) : []
    await send({ to: order.email, bcc, replyTo: store.store_email, ...orderEmail(kind, order, store, site()) })
    await db().from('orders').update({ emails_sent: [...new Set([...order.emails_sent, kind])], email_error: null }).eq('id', orderId)
  } catch (e) {
    // The order stands either way; a missing email must never undo it.
    console.error(`The "${kind}" email for order ${orderId} wasn't sent.`, e)
    const reason = e instanceof Error ? e.message.slice(0, 300) : 'Unknown problem'
    await db().from('orders').update({ email_error: reason }).eq('id', orderId).then(() => {}, () => {})
    throw e
  }
}

// What follows a paid order: the confirmation email, and the new stock for the shop and Meta. Call
// it once per order, when mark_order_paid returns true.
//
// It runs before the reply goes out, because Amplify may stop the server the moment it has
// answered. None of it can undo the order, and a slow service holds the customer up for a few
// seconds at most: the admin's order page can send the email again.
import type { APIContext } from 'astro'
import { refreshShop } from './catalogue.ts'
import { emailOrder } from './email.ts'
import { syncOrderToMeta } from './meta.ts'

const MAX_WAIT = 8000

export async function orderConfirmed(orderId: string, cache: APIContext['cache']) {
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    Promise.all([emailOrder(orderId, 'confirmed').catch(() => {}), refreshShop(cache), syncOrderToMeta(orderId)]),
    new Promise((resolve) => {
      timer = setTimeout(() => {
        console.warn(`Order ${orderId}: still finishing after ${MAX_WAIT / 1000} seconds.`)
        resolve(null)
      }, MAX_WAIT)
    }),
  ])
  clearTimeout(timer)
}

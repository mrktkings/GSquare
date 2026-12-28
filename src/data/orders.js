// Order numbers are shown as GSQ-1001. `tone` picks the badge's color.
export const orderCode = (number) => `GSQ-${number}`

export const STATUSES = {
  pending: { label: 'Not paid', tone: 'quiet', says: 'We’re waiting for the payment to come through.' },
  paid: { label: 'To ship', tone: 'warn', says: 'We’ve got your order and we’re getting it ready.' },
  shipped: { label: 'Shipped', tone: 'info', says: 'Your order is on its way.' },
  delivered: { label: 'Delivered', tone: 'good', says: 'Your order has been delivered.' },
  cancelled: { label: 'Cancelled', tone: 'bad', says: 'This order was cancelled.' },
  refunded: { label: 'Refunded', tone: 'bad', says: 'This order was refunded.' },
}
// What the customer reads for the same status.
export const customerLabel = (status) => (status === 'paid' ? 'Confirmed' : STATUSES[status]?.label)

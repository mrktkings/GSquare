// Razorpay's checkout script is only fetched when someone presses Pay.
const SRC = 'https://checkout.razorpay.com/v1/checkout.js'
let loading = null

function load() {
  if (window.Razorpay) return Promise.resolve()
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SRC
    script.onload = resolve
    script.onerror = () => {
      loading = null
      reject(new Error('The payment window didn’t load. Check your connection and try again.'))
    }
    document.head.append(script)
  })
  return loading
}

// Opens the payment window for an order from /api/create-order. Resolves with Razorpay's signed
// ids; rejects with { cancelled: true } if it's closed.
export async function pay(order) {
  await load()
  return new Promise((resolve, reject) => {
    let failure = ''
    const rzp = new window.Razorpay({
      key: order.keyId,
      amount: order.amount,
      currency: order.currency,
      order_id: order.razorpayOrderId,
      name: 'G Square Home Decor',
      description: `Order GSQ-${order.number}`,
      image: new URL('/icon-192.png', window.location.href).href,
      prefill: order.prefill,
      theme: { color: '#1c2d25' },
      handler: resolve,
      modal: {
        // Razorpay keeps its window open after a failed attempt so the customer can retry; the
        // last reason is shown if they give up.
        ondismiss: () =>
          reject(Object.assign(new Error(failure || 'Payment cancelled. Your cart is still here.'), { cancelled: true })),
      },
    })
    rzp.on('payment.failed', (r) => {
      failure = r.error?.description ? `${r.error.description} Your cart is still here.` : ''
    })
    rzp.open()
  })
}

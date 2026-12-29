// The email with a customer's login code. Same look as the order emails.
import { esc, INK, PINE, PLASTER, SANS, SERIF, SOFT } from './order-email.ts'

export function loginEmail(code: string, site: string) {
  const subject = `${code} is your G Square login code`
  const intro = 'Type this code on the page where you asked for it. It works once, for 15 minutes.'
  const ignore = 'Didn’t ask for it? You can ignore this email. Nobody can log in without the code, and we never ask you for it.'
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${PLASTER};-webkit-text-size-adjust:100%;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PLASTER}"><tr><td align="center" style="padding:28px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:480px;background:#ffffff;">
    <tr><td bgcolor="${PINE}" align="center" style="background:${PINE};padding:24px;">
      <a href="${esc(site)}"><img src="${esc(site)}/media/brand/logo.png" width="146" height="56" alt="G Square Home Decor" style="display:block;border:0;color:#ffffff;font-family:${SERIF};font-size:18px;"></a>
    </td></tr>
    <tr><td align="center" style="padding:36px 28px;font-family:${SANS};">
      <h1 style="margin:0;font-family:${SERIF};font-size:26px;line-height:32px;font-weight:400;color:${INK};">Your login code</h1>
      <div style="margin:22px 0;padding:18px 0;background:${PLASTER};font-size:34px;line-height:40px;font-weight:600;letter-spacing:8px;color:${INK};">${code}</div>
      <p style="margin:0;font-size:15px;line-height:23px;color:${INK};">${intro}</p>
      <p style="margin:18px 0 0;font-size:13px;line-height:20px;color:${SOFT};">${ignore}</p>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`
  return { subject, html, text: `Your G Square login code: ${code}\n\n${intro}\n\n${ignore}\n` }
}

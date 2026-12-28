// A product photo. The shop's own photos come in two sizes (name.webp and name.s.webp), and the
// browser picks the one it needs; photos uploaded in the admin come in one.
export default function Photo({ src, alt = '', sizes = '(max-width: 700px) 50vw, 25vw', eager = false, ...rest }) {
  if (!src) return <span className="photo-none" aria-hidden="true" />
  const small = /^\/media\/products\/.*\.webp$/.test(src) ? src.replace(/\.webp$/, '.s.webp') : null
  return (
    <img
      src={src}
      srcSet={small ? `${small} 560w, ${src} 1200w` : undefined}
      sizes={small ? sizes : undefined}
      alt={alt}
      width="1200"
      height="1200"
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      {...rest}
    />
  )
}

// The small version, for thumbnails.
export const thumb = (src) => (/^\/media\/products\/.*\.webp$/.test(src || '') ? src.replace(/\.webp$/, '.s.webp') : src)

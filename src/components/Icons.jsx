// Line icons, drawn on a 24 grid. They take the color of the text around them. Every icon is
// decoration: the button or link around it carries the words (or an aria-label).
const icon = (paths) =>
  function Icon({ size = 22, ...rest }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
        {paths}
      </svg>
    )
  }

export const MenuIcon = icon(<path d="M4 7h16M4 12h16M4 17h16" />)
export const CloseIcon = icon(<path d="M6 6l12 12M18 6L6 18" />)
export const SearchIcon = icon(<><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>)
export const CartIcon = icon(<><path d="M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8L5 8z" /><path d="M8.5 10V7a3.5 3.5 0 0 1 7 0v3" /></>)
export const HeartIcon = icon(<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />)
export const ChevronIcon = icon(<path d="M7 10l5 5 5-5" />)
export const ArrowIcon = icon(<path d="M5 12h14M13 6l6 6-6 6" />)
export const BackIcon = icon(<path d="M19 12H5M11 6l-6 6 6 6" />)
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />)
export const MinusIcon = icon(<path d="M5 12h14" />)
export const CheckIcon = icon(<path d="M5 12.5l4.5 4.5L19 7.5" />)
export const TruckIcon = icon(<><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" /><circle cx="7.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>)
export const RulerIcon = icon(<><path d="M3 15L15 3l6 6L9 21z" /><path d="M7 11l2 2M10 8l2.5 2.5M13 5l2 2" /></>)
export const RoomIcon = icon(<><path d="M4 4v16h16V4" /><path d="M12 4v4M8.5 12a3.5 3.5 0 0 1 7 0z" /></>)
export const MailIcon = icon(<><rect x="3.5" y="5.5" width="17" height="13" rx="1" /><path d="M4 7l8 6 8-6" /></>)
export const PhoneIcon = icon(<path d="M7 4l3 4-2 2c1 2.5 3.5 5 6 6l2-2 4 3-1.5 3C12 20.5 3.5 12 4 5.5z" />)
export const ClockIcon = icon(<><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>)
export const PhotoIcon = icon(<><rect x="3.5" y="5" width="17" height="14" rx="1" /><circle cx="9" cy="10" r="1.5" /><path d="M4 17l5-4 3 2.5 4-4.5 4.5 5" /></>)
export const TrashIcon = icon(<path d="M5 7h14M10 4h4M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5" />)
export const ExternalIcon = icon(<path d="M14 5h5v5M19 5l-8 8M17 14v5H5V7h5" />)
export const HomeIcon = icon(<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />)
export const BoxIcon = icon(<><path d="M4 8l8-4 8 4v8l-8 4-8-4z" /><path d="M4 8l8 4 8-4M12 12v8" /></>)
export const LampIcon = icon(<><path d="M12 3v4M6 13a6 6 0 0 1 12 0z" /><path d="M10 16a2 2 0 0 0 4 0" /></>)
export const GlassIcon = icon(<><circle cx="12" cy="12" r="8" /><path d="M8 5l3 6-6 3M11 11l6-3M11 11l4 8" /></>)
export const PeopleIcon = icon(<><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M15.5 6a3 3 0 0 1 0 5.5M17 14a5.5 5.5 0 0 1 3.5 5" /></>)
export const PersonIcon = icon(<><circle cx="12" cy="8.5" r="3.6" /><path d="M5 20a7 7 0 0 1 14 0" /></>)
export const TagIcon = icon(<><path d="M4 4h8l8 8-8 8-8-8z" /><circle cx="8.5" cy="8.5" r="1.2" /></>)
export const StoreIcon = icon(<><path d="M4 9l1.5-5h13L20 9M5 11v9h14v-9M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9" /></>)
export const SignOutIcon = icon(<path d="M10 5H5v14h5M14 8l4 4-4 4M18 12H9" />)
export const DownloadIcon = icon(<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14" />)
export const DragIcon = icon(<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="2.6" />)

const solid = (path) =>
  function Icon({ size = 20 }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d={path} />
      </svg>
    )
  }
export const WhatsAppIcon = solid('M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3zm0 1.7a7.3 7.3 0 1 1-3.9 13.5l-.3-.2-2.5.7.7-2.4-.2-.3A7.3 7.3 0 0 1 12 4.7zM9 7.8c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.8 2.8 4.4 3.8 2.2.8 2.6.7 3.1.6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3l-1.7-.8c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6 6 0 0 1-3-2.6c-.2-.3 0-.4.1-.6l.6-.7c.1-.2 0-.4 0-.5L10 8.2c-.2-.4-.4-.4-.6-.4z')
export const InstagramIcon = icon(<><rect x="4" y="4" width="16" height="16" rx="4.5" /><circle cx="12" cy="12" r="3.6" /><path d="M16.8 7.2h.01" strokeWidth="2.4" /></>)
export const FacebookIcon = solid('M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.8v3h2.6V21z')
export const TikTokIcon = solid('M16.5 3c.3 2 1.5 3.3 3.5 3.5v2.8a7 7 0 0 1-3.5-1v6.3a5.6 5.6 0 1 1-5.6-5.6l.7.1v2.9a2.7 2.7 0 1 0 2 2.6V3z')
export const PinterestIcon = solid('M12 3a9 9 0 0 0-3.3 17.4c-.1-.7-.1-1.8 0-2.6l1.1-4.5s-.3-.5-.3-1.3c0-1.3.7-2.2 1.6-2.2.8 0 1.1.6 1.1 1.2 0 .8-.5 1.9-.7 2.9-.2.9.4 1.6 1.3 1.6 1.5 0 2.7-1.6 2.7-3.9 0-2-1.5-3.5-3.5-3.5a3.7 3.7 0 0 0-3.9 3.7c0 .7.3 1.5.6 1.9l.1.2-.3.9c0 .2-.1.2-.3.1-1.1-.5-1.7-2-1.7-3.2 0-2.6 1.9-5 5.5-5 2.9 0 5.1 2.1 5.1 4.8 0 2.9-1.8 5.2-4.3 5.2-.9 0-1.7-.4-1.9-1l-.5 2c-.2.7-.7 1.6-1 2.1A9 9 0 1 0 12 3z')

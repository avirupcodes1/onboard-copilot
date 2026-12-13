// The brand mark — the robot-head crop of the mascot. Served at 96px (WebP with a
// PNG fallback) because it never renders larger than ~40px; the 465px original
// (public/logo.png, 213 KB) stays for the README.
export default function Logo({ className = 'h-8 w-8 rounded-lg' }) {
  return (
    <picture>
      <source srcSet="/logo-96.webp" type="image/webp" />
      <img src="/logo-96.png" alt="OnboardCopilot logo" width="96" height="96" decoding="async" className={`${className} object-cover`} />
    </picture>
  )
}

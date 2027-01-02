import { useState } from 'react'

/** The signed-in user's picture, or their initial when there isn't one to show. */
export default function Avatar({ name, url }: { name: string; url: string | null }) {
  // Remember which URL failed, not just that one did, so a new picture gets a try.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const label = `Signed in as ${name}`

  if (!url || url === failedUrl) {
    return (
      <span
        role="img"
        aria-label={label}
        className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-semibold text-zinc-300"
      >
        {Array.from(name)[0]?.toUpperCase()}
      </span>
    )
  }

  return (
    <img
      src={url}
      alt={label}
      width={28}
      height={28}
      // Google's image host can refuse requests that carry a referrer.
      referrerPolicy="no-referrer"
      onError={() => setFailedUrl(url)}
      className="h-7 w-7 shrink-0 rounded-full bg-white/10 object-cover"
    />
  )
}

import { authorLinks, linkLabel, type PackInfo } from "@marnikit/portraits"
import { Link2, X } from "lucide-react"
import { useEffect, useState } from "react"
import type { Studio } from "./workspace"

type Text = Studio["t"]["organize"]

function SiteIcon({ url }: { url: string }) {
  const [image, setImage] = useState<string | null>(null)
  useEffect(() => {
    let mounted = true
    void window.portraits
      .authorIcon(url)
      .then((src) => {
        if (mounted) setImage(src)
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [url])
  return image ? (
    <img alt="" src={image} onError={() => setImage(null)} />
  ) : (
    <Link2 aria-hidden="true" />
  )
}

export function LinkChips({
  info,
  t,
  remove,
}: {
  info: PackInfo
  t: Text
  remove?: (url: string) => void
}) {
  const [failed, setFailed] = useState(false)
  const links = authorLinks(info)
  if (!links.length) return null
  async function open(url: string) {
    setFailed(!(await window.portraits.openAuthorLink(url).catch(() => false)))
  }
  const chips = links.map((url) => {
    const content = (
      <>
        <SiteIcon url={url} />
        <span dir="ltr">{linkLabel(url)}</span>
      </>
    )
    return remove ? (
      <div className="author-chip" key={url} title={url}>
        {content}
        <button
          type="button"
          title={t.removeLink}
          aria-label={`${t.removeLink} ${url}`}
          onClick={() => remove(url)}
        >
          <X />
        </button>
      </div>
    ) : (
      <button
        type="button"
        className="author-chip"
        key={url}
        title={url}
        aria-label={url}
        onClick={() => void open(url)}
      >
        {content}
      </button>
    )
  })
  if (remove) return <>{chips}</>
  return (
    <fieldset className="author-links" aria-label={t.authorLinks}>
      {chips}
      {failed && <p role="alert">{t.openFailed}</p>}
    </fieldset>
  )
}

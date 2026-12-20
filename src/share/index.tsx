import { useEffect, useRef, useState, type ChangeEvent, type MouseEvent } from 'react'
import { Copy, Download, ExternalLink, Share2, X } from 'lucide-react'
import { STORY_SLIDES, TOTAL_STORY_MS } from '../story/model'
import { type ShareProps } from '../types'
import { battlePoints, battleRows } from './battle'
import { cardEndpoint, cardMarkdown, formatCount, renderCard, svgImage, type CardTheme, type CardVariant } from './card'
import { exportImage, IMAGE_SIZES, saveFile, svgToPng, VIDEO_SIZES, type ImageKind } from './canvas'
import type { VideoSupport } from './video'
import './share.css'

type Page = 'Images' | 'Video' | 'README' | 'Link'
const imageKinds: { value: ImageKind; label: string }[] = [
  { value: 'summary', label: 'Summary card' }, { value: 'dna', label: 'Coding DNA' }, { value: 'slide', label: 'Current slide' },
]

const duration = TOTAL_STORY_MS / 1000

function copyToClipboard(value: string) {
  if (navigator.clipboard) return navigator.clipboard.writeText(value)
  return Promise.reject(new Error('Clipboard access is unavailable.'))
}

function shareText({ recap, opponent }: ShareProps) {
  const year = recap.current.year
  if (recap.current.source === 'demo') return `See a fictional ${year} GitHub recap in the GitRecapped demo.`
  if (opponent) {
    const points = battlePoints(battleRows(recap, opponent))
    return `@${recap.profile.login} vs. @${opponent.profile.login} on GitHub in ${year} · ${points.left} to ${points.right} in public activity categories.`
  }
  const total = recap.stats.total
  const active = recap.stats.active
  if (total != null && active != null) return `@${recap.profile.login} on GitHub in ${year} · ${formatCount(total)} contributions across ${formatCount(active)} active days.`
  return `See @${recap.profile.login}'s ${year} GitHub recap.`
}

function socialLinks(url: string, text: string) {
  const link = encodeURIComponent(url)
  const message = encodeURIComponent(text)
  return [
    { name: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${link}` },
    { name: 'X', href: `https://twitter.com/intent/tweet?url=${link}&text=${message}` },
    { name: 'Reddit', href: `https://www.reddit.com/submit?url=${link}&title=${message}` },
    { name: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` },
  ]
}

function ShareDialog(props: ShareProps) {
  const { recap, opponent, slide, mode, apiBase, url, onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const exportJob = useRef<AbortController | null>(null)
  const [page, setPage] = useState<Page>(!opponent && mode === 'embed' ? 'README' : 'Images')
  const [kind, setKind] = useState<ImageKind>(opponent ? 'battle' : mode === 'dna' || mode === 'slide' ? mode : 'summary')
  const [imageSize, setImageSize] = useState(0)
  const [videoSize, setVideoSize] = useState(0)
  const [videoSupport, setVideoSupport] = useState<VideoSupport | 'checking'>('checking')
  const [progress, setProgress] = useState<number | null>(null)
  const [imageBusy, setImageBusy] = useState(false)
  const [imagePreview, setImagePreview] = useState('')
  const [previewError, setPreviewError] = useState(false)
  const [theme, setTheme] = useState<CardTheme>('dark')
  const [variant, setVariant] = useState<CardVariant>('full')
  const [notice, setNotice] = useState('')
  const [previewFailure, setPreviewFailure] = useState('')
  const options: Page[] = opponent ? ['Images', 'Link'] : ['Images', 'Video', 'README', 'Link']
  const suggested = shareText(props)
  const dynamicCard = apiBase && recap.current.source !== 'demo' ? cardEndpoint(apiBase, recap, theme, variant) : ''
  const markdown = dynamicCard ? cardMarkdown(recap, dynamicCard, url) : ''
  const readmeCard = page === 'README' ? renderCard(recap, theme, variant) : ''
  const size = IMAGE_SIZES[imageSize]
  const selectedImage = imageKinds.find(option => option.value === kind)
  const imageTitle = opponent ? 'Battle card' : kind === 'slide' ? STORY_SLIDES[slide]?.title ?? 'Current slide' : selectedImage?.label
  const fileStem = `${recap.profile.login}${opponent ? `-vs-${opponent.profile.login}` : ''}-${recap.current.year}`

  useEffect(() => {
    const node = dialog.current
    if (!node) return
    node.showModal()
    return () => {
      exportJob.current?.abort()
      node.close()
    }
  }, [])

  useEffect(() => {
    if (page !== 'Images') return
    let active = true
    let objectUrl = ''
    const size = IMAGE_SIZES[imageSize]
    const ratio = 540 / Math.max(size.width, size.height)
    setImagePreview('')
    setPreviewError(false)
    void exportImage(recap, { width: Math.round(size.width * ratio), height: Math.round(size.height * ratio) }, kind, slide, opponent)
      .then(blob => {
        if (active) {
          objectUrl = URL.createObjectURL(blob)
          setImagePreview(objectUrl)
        }
      }).catch(() => { if (active) setPreviewError(true) })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [page, imageSize, kind, opponent, recap, slide])

  useEffect(() => {
    if (page !== 'Video') return
    let active = true
    setVideoSupport('checking')
    void import('./video').then(module => module.detectVideo(VIDEO_SIZES[videoSize])).then(
      support => { if (active) setVideoSupport(support) },
      () => { if (active) setVideoSupport(null) },
    )
    return () => { active = false }
  }, [page, videoSize])

  const close = () => {
    exportJob.current?.abort()
    onClose()
  }

  async function downloadImage(staticReadme = false) {
    setImageBusy(true)
    setNotice('')
    try {
      const png = staticReadme ? await svgToPng(readmeCard) : await exportImage(recap, size, kind, slide, opponent)
      const descriptor = staticReadme ? `readme-${theme}-${variant}` : kind === 'slide' ? `slide-${slide + 1}` : kind
      saveFile(png, `gitrecapped-${fileStem}-${descriptor}.png`)
      setNotice('PNG downloaded.')
    } catch {
      setNotice('The PNG could not be created. Try again.')
    } finally {
      setImageBusy(false)
    }
  }

  async function downloadVideo() {
    if (!videoSupport || videoSupport === 'checking' || exportJob.current) return
    const controller = new AbortController()
    exportJob.current = controller
    setProgress(0)
    setNotice('')
    try {
      const { exportVideo } = await import('./video')
      const video = await exportVideo(recap, { size: VIDEO_SIZES[videoSize], support: videoSupport, signal: controller.signal, onProgress: setProgress })
      if (controller.signal.aborted) return
      saveFile(video, `gitrecapped-${fileStem}.mp4`)
      setNotice('MP4 downloaded.')
    } catch {
      setNotice(controller.signal.aborted ? 'Export cancelled.' : 'The video encoder stopped. Try a smaller resolution or a different browser.')
    } finally {
      exportJob.current = null
      setProgress(null)
    }
  }

  async function copy(value: string, message: string) {
    try {
      await copyToClipboard(value)
      setNotice(message)
    } catch {
      setNotice('Clipboard access is unavailable. Select and copy the text directly.')
    }
  }

  async function openNativeShare() {
    try {
      await navigator.share({ title: 'GitRecapped', text: suggested, url })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setNotice('The share menu could not open. You can copy the link below.')
    }
  }

  function dismissBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close()
  }

  return <dialog ref={dialog} className="gr-share" aria-labelledby="gr-share-title" onCancel={event => { event.preventDefault(); close() }} onClick={dismissBackdrop}>
    <div className="gr-share-inner">
      <header className="gr-share-header">
        <div>
          <p className="gr-share-handle">@{recap.profile.login}{opponent && ` vs. @${opponent.profile.login}`} / {recap.current.year}</p>
          <h2 id="gr-share-title">Share {opponent ? 'battle' : 'recap'}</h2>
        </div>
        <button className="gr-share-close" type="button" aria-label="Close sharing" onClick={close}><X aria-hidden="true" size={22} /></button>
      </header>
      <nav className="gr-share-tabs" aria-label="Sharing options">
        {options.map(option => <button type="button" aria-pressed={page === option} key={option} onClick={() => { setPage(option); setNotice('') }}>{option}</button>)}
      </nav>
      {page === 'Images' && <div className="gr-share-split">
        <div className="gr-share-preview" aria-busy={!imagePreview && !previewError}>
          {imagePreview ? <img src={imagePreview} alt={`${imageTitle} preview`} /> : <p>{previewError ? 'Preview unavailable' : 'Preparing preview…'}</p>}
        </div>
        <div className="gr-share-fields">
          {!opponent && <label>Image <select value={kind} onChange={(event: ChangeEvent<HTMLSelectElement>) => setKind(event.target.value as ImageKind)}>
            {imageKinds.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select></label>}
          {opponent && <h3>Battle card</h3>}
          {kind === 'slide' && <p className="gr-share-note">{imageTitle}</p>}
          <label>Format <select value={imageSize} onChange={event => setImageSize(Number(event.target.value))}>
            {IMAGE_SIZES.map((option, index) => <option key={option.label} value={index}>{option.label}</option>)}
          </select></label>
          <button className="gr-share-primary" type="button" onClick={() => void downloadImage()} disabled={imageBusy}><Download size={17} aria-hidden="true" /> {imageBusy ? 'Creating PNG…' : 'Download PNG'}</button>
        </div>
      </div>}
      {page === 'Video' && <div className="gr-share-fields gr-share-video">
        <div>
          <h3>Full recap video</h3>
          <p className="gr-share-note">All {STORY_SLIDES.length} slides · {Math.floor(duration / 60)} min {duration % 60} sec · MP4</p>
        </div>
        <label>Resolution <select value={videoSize} disabled={progress != null} onChange={event => setVideoSize(Number(event.target.value))}>
          {VIDEO_SIZES.map((option, index) => <option key={option.label} value={index}>{option.label}</option>)}
        </select></label>
        {videoSupport === 'checking' && <p className="gr-share-note" role="status">Checking video support…</p>}
        {videoSupport === null && <p className="gr-share-note" role="status">MP4 export is unavailable at this resolution in your browser. {videoSize > 1 ? 'Try a 720p resolution or open the recap in Chrome or Edge.' : 'Open the recap in a current version of Chrome or Edge to export.'}</p>}
        {videoSupport === 'recorder' && <p className="gr-share-note">Keep this tab in view while your browser renders the full recap in real time.</p>}
        {videoSupport === 'vp9' && <p className="gr-share-note">This browser exports VP9 in MP4. Playback support varies by app.</p>}
        {progress != null ? <div className="gr-share-encoding">
          <div><label htmlFor="gr-share-progress">Exporting video</label><span>{Math.floor(progress * 100)}%</span></div>
          <progress id="gr-share-progress" value={progress} max={1} />
          <button type="button" className="gr-share-secondary" onClick={() => exportJob.current?.abort()}>Cancel export</button>
        </div> : <button className="gr-share-primary" type="button" disabled={!videoSupport || videoSupport === 'checking'} onClick={() => void downloadVideo()}><Download size={17} aria-hidden="true" /> Export MP4</button>}
      </div>}
      {page === 'README' && <div className="gr-share-fields">
        <div className="gr-share-format">
          <label>Theme <select value={theme} onChange={event => setTheme(event.target.value as CardTheme)}><option value="dark">Dark</option><option value="light">Light</option></select></label>
          <label>Card size <select value={variant} onChange={event => setVariant(event.target.value as CardVariant)}><option value="full">Full</option><option value="compact">Compact</option></select></label>
        </div>
        <div className="gr-share-preview gr-share-readme-preview">
          <img src={dynamicCard && previewFailure !== dynamicCard ? dynamicCard : svgImage(readmeCard)} alt={`${theme} ${variant} README card preview`} onError={() => { if (dynamicCard) setPreviewFailure(dynamicCard) }} />
        </div>
        {dynamicCard && previewFailure === dynamicCard && <p className="gr-share-note">The live image endpoint could not load. This preview uses the data in your recap.</p>}
        {markdown ? <label>GitHub README Markdown <textarea readOnly rows={2} value={markdown} onFocus={event => event.currentTarget.select()} /></label>
          : <p className="gr-share-note">{recap.current.source === 'demo' ? 'Live README cards are available for public GitHub profiles.' : 'Live README cards require the GitRecapped API.'} You can download this preview.</p>}
        <div className="gr-share-actions">
          {markdown && <button className="gr-share-primary" type="button" onClick={() => void copy(markdown, 'Markdown copied.')}><Copy size={16} aria-hidden="true" /> Copy Markdown</button>}
          <button className="gr-share-secondary" type="button" disabled={imageBusy} onClick={() => void downloadImage(true)}><Download size={16} aria-hidden="true" /> Download static PNG</button>
        </div>
      </div>}
      {page === 'Link' && <div className="gr-share-fields">
        <label>Public {opponent ? 'battle' : 'recap'} link <input type="url" readOnly value={url} onFocus={event => event.currentTarget.select()} /></label>
        <label>Suggested text <textarea readOnly rows={2} value={suggested} onFocus={event => event.currentTarget.select()} /></label>
        <div className="gr-share-actions">
          <button type="button" className="gr-share-primary" onClick={() => void copy(url, 'Link copied.')}><Copy size={17} aria-hidden="true" /> Copy link</button>
          {typeof navigator.share === 'function' && <button type="button" className="gr-share-secondary" onClick={() => void openNativeShare()}><Share2 size={17} aria-hidden="true" /> Share…</button>}
        </div>
        <div className="gr-share-networks">
          {socialLinks(url, suggested).map(network => <a key={network.name} href={network.href} target="_blank" rel="noopener noreferrer">{network.name} <ExternalLink size={13} aria-hidden="true" /></a>)}
        </div>
      </div>}
      <p className="gr-share-notice" role="status">{notice}</p>
    </div>
  </dialog>
}

export function Share(props: ShareProps) {
  if (props.recap.privateIncluded || props.opponent?.privateIncluded) return null
  return <ShareDialog {...props} />
}

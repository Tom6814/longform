import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import katex from 'katex'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, BookOpen, Bookmark, Check, Gauge, LibraryBig, Moon, NotebookPen, Plus, Search, Settings, SunMedium, Trash2, Type, X } from 'lucide-react'
import { Button, Glass, Input, SegmentedControl, Slider, Switch, TabBar } from 'glisse'
import 'glisse/styles.css'
import 'katex/dist/katex.min.css'
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import { fmtDate, pct, words } from './api.js'
import { addVocabulary, deleteArticle, getAISettings, getAppSettings, getArticle, getLibrary, getStats, getVocabulary, saveAISettings, saveAppSettings, saveProgress, saveProgressBeacon, translateText, updateArticle } from './bridge.js'
import { I18nContext, makeT, useI18n } from './i18n.js'
import './styles.css'

function useDarkMode() {
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem('longform-theme')
    if (saved) return saved === 'dark'
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches || false
  })
  const [palette, setPalette] = useState(() => localStorage.getItem('longform-dark-palette') || 'slate')
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.documentElement.dataset.palette = palette
    localStorage.setItem('longform-theme', dark ? 'dark' : 'light')
    localStorage.setItem('longform-dark-palette', palette)
  }, [dark, palette])
  return [dark, setDark, palette, setPalette]
}

function parseRoute() {
  const parts = location.pathname.split('/').filter(Boolean)
  if (parts[0] === 'article' && parts[1]) return { view: 'reader', articleId: decodeURIComponent(parts[1]) }
  if (parts[0] === 'progress') return { view: 'dashboard', articleId: null }
  if (parts[0] === 'words') return { view: 'vocabulary', articleId: null }
  if (parts[0] === 'settings') return { view: 'settings', articleId: null }
  return { view: 'library', articleId: null }
}

function pathFor(view, articleId) {
  if (view === 'reader' && articleId) return `/article/${encodeURIComponent(articleId)}`
  if (view === 'dashboard') return '/progress'
  if (view === 'vocabulary') return '/words'
  if (view === 'settings') return '/settings'
  return '/library'
}

function App() {
  const initialRoute = useMemo(parseRoute, [])
  const [view, setViewState] = useState(initialRoute.view)
  const [articleId, setArticleId] = useState(initialRoute.articleId)
  const [articles, setArticles] = useState([])
  const [stats, setStats] = useState(null)
  const [vocabulary, setVocabulary] = useState([])
  const [dark, setDark, palette, setPalette] = useDarkMode()
  const [appSettings, setAppSettings] = useState({ language: 'en', readerChrome: 'click', readerToc: true, readerTocSide: 'left' })

  const navigate = useCallback((nextView, nextArticleId = null, replace = false) => {
    const id = nextView === 'reader' ? nextArticleId : null
    setViewState(nextView)
    setArticleId(id)
    const path = pathFor(nextView, id)
    if (location.pathname !== path) window.history[replace ? 'replaceState' : 'pushState']({}, '', path)
  }, [])

  useEffect(() => {
    if (location.pathname === '/') window.history.replaceState({}, '', '/library')
    const onPop = () => {
      const route = parseRoute()
      setViewState(route.view)
      setArticleId(route.articleId)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    getAppSettings().then(res => setAppSettings({
      language: res.settings.language === 'zh' ? 'zh' : 'en',
      readerChrome: res.settings.readerChrome === 'move' ? 'move' : 'click',
      readerToc: res.settings.readerToc !== false,
      readerTocSide: res.settings.readerTocSide === 'right' ? 'right' : 'left',
    })).catch(console.error)
  }, [])

  const refresh = useCallback(async () => {
    const [library, statRes, vocabRes] = await Promise.all([getLibrary(), getStats(), getVocabulary()])
    setArticles(library.articles || [])
    setStats(statRes.stats)
    setVocabulary(vocabRes.vocabulary || [])
  }, [])

  useEffect(() => { refresh().catch(console.error) }, [refresh])

  const updateAppSettings = useCallback(async (patch) => {
    const next = { ...appSettings, ...patch }
    setAppSettings(next)
    try {
      const res = await saveAppSettings(next)
      setAppSettings({
        language: res.settings.language === 'zh' ? 'zh' : 'en',
        readerChrome: res.settings.readerChrome === 'move' ? 'move' : 'click',
        readerToc: res.settings.readerToc !== false,
      readerTocSide: res.settings.readerTocSide === 'right' ? 'right' : 'left',
      })
    } catch (e) { console.error(e) }
  }, [appSettings])

  const language = appSettings.language === 'zh' ? 'zh' : 'en'
  const locale = language === 'zh' ? 'zh-CN' : 'en-US'
  const t = useMemo(() => makeT(language), [language])
  const i18n = useMemo(() => ({ language, locale, t }), [language, locale, t])
  useEffect(() => { document.documentElement.lang = locale }, [locale])

  const openArticle = (id) => navigate('reader', id)
  const navItems = [
    { value: 'library', label: t('navLibrary'), icon: <LibraryBig /> },
    { value: 'dashboard', label: t('navProgress'), icon: <Gauge /> },
    { value: 'vocabulary', label: t('navWords'), icon: <NotebookPen /> },
    { value: 'settings', label: t('navSettings'), icon: <Settings /> },
  ]

  const content = view === 'reader'
    ? <Reader id={articleId} dark={dark} readerChrome={appSettings.readerChrome} readerToc={appSettings.readerToc} readerTocSide={appSettings.readerTocSide} updateAppSettings={updateAppSettings} onBack={() => { navigate('library'); refresh() }} refresh={refresh} />
    : <div className="app-shell">
      <div className="ambient" aria-hidden="true" />
      <header className="app-chrome">
        <button className="wordmark" onClick={() => navigate('library')}>Longform</button>
        <button className="theme-toggle" onClick={() => setDark(!dark)} aria-label={dark ? t('toLightMode') : t('toDarkMode')}>
          {dark ? <SunMedium size={17} /> : <Moon size={17} />}
        </button>
      </header>
      <main className="app-screen">
        {view === 'library' && <LibraryView articles={articles} openArticle={openArticle} />}
        {view === 'dashboard' && <Dashboard stats={stats} articles={articles} openArticle={openArticle} />}
        {view === 'vocabulary' && <VocabularyView vocabulary={vocabulary} articles={articles} refresh={refresh} />}
        {view === 'settings' && <SettingsView dark={dark} setDark={setDark} palette={palette} setPalette={setPalette} appSettings={appSettings} updateAppSettings={updateAppSettings} />}
      </main>
      <nav className="bottom-dock" aria-label={t('mainNavigation')}>
        <TabBar items={navItems} value={view} onValueChange={navigate} />
      </nav>
    </div>

  return <I18nContext.Provider value={i18n}>{content}</I18nContext.Provider>
}

function LibraryView({ articles, openArticle }) {
  const { t, locale } = useI18n()
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchRef = useRef(null)
  const base = articles.filter(a => a.status !== 'archived')
  const q = query.trim().toLowerCase()
  const visible = q ? base.filter(a => [a.title, a.excerpt, a.author, a.siteName, a.url].filter(Boolean).join(' ').toLowerCase().includes(q)) : base
  const totalWords = base.reduce((sum, a) => sum + (a.wordCount || 0), 0)
  const expanded = searchOpen || q.length > 0
  useEffect(() => { if (expanded) searchRef.current?.focus() }, [expanded])
  return <section className="view library-view">
    <header className="view-head library-head">
      <div>
        <h1>{t('libraryTitle')}</h1>
        <p>{base.length ? t('libraryCount', { count: base.length, words: words(totalWords) }) : t('libraryEmptyMeta')}</p>
      </div>
      {base.length > 0 && <div className={`library-search ${expanded ? 'is-open' : ''}`}>
        {expanded
          ? <Input ref={searchRef} value={query} onValueChange={setQuery} icon={<Search size={14} />} placeholder={t('searchPlaceholder')} clearable onBlur={() => { if (!query) setSearchOpen(false) }} />
          : <button className="search-toggle" aria-label={t('searchLabel')} onClick={() => setSearchOpen(true)}><Search size={16} /></button>}
      </div>}
    </header>
    {base.length === 0 ? <EmptyLibrary /> : visible.length === 0 ? <p className="muted empty-search">{t('noSearchResults')}</p> : <div className="article-list">
      {visible.map(a => <button className="quiet-article" key={a.id} onClick={() => openArticle(a.id)}>
        <span className="quiet-article-main">
          <strong>{a.title}</strong>
          {a.excerpt && <span className="quiet-excerpt">{a.excerpt}</span>}
          <small>{a.siteName || host(a.url)} · {words(a.wordCount)} words · {fmtDate(a.createdAt, locale)}</small>
        </span>
        <span className="quiet-progress">
          <b>{pct(a.progress)}</b>
          <i><em style={{ width: pct(a.progress) }} /></i>
        </span>
      </button>)}
    </div>}
  </section>
}

function EmptyLibrary() {
  const { t } = useI18n()
  return <Glass className="empty-glass">
    <BookOpen size={24} strokeWidth={1.6} />
    <h2>{t('emptyLibraryTitle')}</h2>
    <p>{t('emptyLibraryBody')}</p>
  </Glass>
}

function Dashboard({ stats, articles, openArticle }) {
  const { t, locale } = useI18n()
  const active = articles.filter(a => a.status === 'reading' || (a.progress > 0 && a.status !== 'finished')).slice(0, 6)
  const finished = articles.filter(a => a.status === 'finished').slice(0, 4)
  return <section className="view dashboard-view">
    <header className="view-head">
      <div>
        <h1>{t('progressTitle')}</h1>
        <p>{stats ? t('progressSummary', { minutes: stats.readingMinutes, words: words(stats.wordsRead) }) : t('progressLoading')}</p>
      </div>
    </header>
    <div className="quiet-stats">
      <Metric label={t('metricArticles')} value={stats?.articleCount ?? 0} />
      <Metric label={t('metricReading')} value={stats?.readingCount ?? 0} />
      <Metric label={t('metricFinished')} value={stats?.finishedCount ?? 0} />
      <Metric label={t('metricWords')} value={stats?.vocabularyCount ?? 0} />
    </div>
    <section className="quiet-section">
      <h2>{t('continueReading')}</h2>
      {active.length === 0 && <p className="muted">{t('noActiveArticles')}</p>}
      {active.map(a => <button className="reading-row" key={a.id} onClick={() => openArticle(a.id)}>
        <span>{a.title}</span>
        <b>{pct(a.progress)}</b>
        <i><em style={{ width: pct(a.progress) }} /></i>
      </button>)}
    </section>
    {finished.length > 0 && <section className="quiet-section">
      <h2>{t('recentlyFinished')}</h2>
      {finished.map(a => <button className="finished-row" key={a.id} onClick={() => openArticle(a.id)}>
        <span>{a.title}</span><small>{fmtDate(a.lastReadAt || a.updatedAt, locale)}</small>
      </button>)}
    </section>}
  </section>
}

function Metric({ label, value }) {
  return <div className="metric"><b>{value}</b><span>{label}</span></div>
}

function VocabularyView({ vocabulary, articles, refresh }) {
  const { t, locale } = useI18n()
  const articleMap = useMemo(() => Object.fromEntries(articles.map(a => [a.id, a.title])), [articles])
  const [term, setTerm] = useState('')
  const [draft, setDraft] = useState('')
  const [meaning, setMeaning] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  async function lookup(e) {
    e?.preventDefault()
    const text = term.trim()
    if (!text || busy) return
    setDraft(text)
    setMeaning('')
    setNote('')
    setBusy(true)
    try {
      const res = await translateText({ text, context: text })
      setMeaning(res.meaning)
    } catch {
      setNote(t('manualTranslation'))
    } finally {
      setBusy(false)
    }
  }

  async function saveDraft() {
    await addVocabulary({ term: draft, meaning: meaning.trim(), context: '', articleId: '' })
    setTerm('')
    setDraft('')
    setMeaning('')
    setNote('')
    refresh()
  }

  return <section className="view vocab-view">
    <header className="view-head">
      <div>
        <h1>Words Book</h1>
        <p>{vocabulary.length ? t('wordsCount', { count: vocabulary.length }) : t('wordsEmptyMeta')}</p>
      </div>
    </header>
    <form className="word-add" onSubmit={lookup}>
      <Input value={term} onValueChange={setTerm} icon={<Plus size={15} />} placeholder={t('addWordPlaceholder')} clearable />
      <Button size="sm" type="submit" loading={busy}>{t('lookupWord')}</Button>
    </form>
    {draft && <Glass className="word-draft">
      <strong>{draft}</strong>
      <textarea value={meaning} onChange={e => setMeaning(e.target.value)} placeholder={busy ? t('translatingPlaceholder') : t('meaningPlaceholder')} />
      <div><span>{busy ? t('translating') : (note || t('editableMeaning'))}</span><Button size="sm" tint icon={<Bookmark size={14}/>} disabled={busy || !meaning.trim()} onClick={saveDraft}>{t('saveShort')}</Button></div>
    </Glass>}
    {vocabulary.length === 0 ? <Glass className="empty-glass"><NotebookPen size={24} strokeWidth={1.6}/><h2>{t('emptyWordsTitle')}</h2><p>{t('emptyWordsBody')}</p></Glass> : <div className="words-list">
      {vocabulary.map(v => <article className="word-entry" key={v.id}>
        <h2>{v.term}</h2>
        <p>{v.meaning || t('noMeaning')}</p>
        {v.context && <details className="word-context">
          <summary>{t('originalContext')}</summary>
          <blockquote>{v.context}</blockquote>
        </details>}
        <small>{articleMap[v.articleId] || t('manualAdd')} · {fmtDate(v.createdAt, locale)}</small>
      </article>)}
    </div>}
  </section>
}

function SettingsView({ dark, setDark, palette, setPalette, appSettings, updateAppSettings }) {
  const { t } = useI18n()
  const [settings, setSettings] = useState({ baseUrl: '', model: '', hasKey: false })
  const [apiKey, setApiKey] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => { getAISettings().then(r => setSettings(r.settings)).catch(e => setMessage(e.message)) }, [])
  async function save(e) {
    e.preventDefault()
    const res = await saveAISettings({ ...settings, apiKey })
    setSettings(res.settings); setApiKey(''); setMessage(t('saved'))
  }
  const mcpUrl = `${location.origin}/mcp`
  return <section className="view settings-view">
    <header className="view-head">
      <div>
        <h1>{t('settingsTitle')}</h1>
        <p>{t('settingsSubtitle')}</p>
      </div>
    </header>
    <Glass className="settings-panel settings-simple">
      <section className="settings-section">
        <h2>{t('appearance')}</h2>
        <div className="settings-grid">
          <div className="setting-row">
            <span>{t('interfaceLanguage')}</span>
            <SegmentedControl value={appSettings.language} onValueChange={language => updateAppSettings({ language })} items={[{ value: 'en', label: 'EN' }, { value: 'zh', label: '中文' }]} />
          </div>
          <div className="setting-row">
            <span>{t('darkMode')}</span>
            <SegmentedControl value={dark ? 'dark' : 'light'} onValueChange={v => setDark(v === 'dark')} items={[{ value: 'light', label: t('light') }, { value: 'dark', label: t('dark') }]} />
          </div>
          <div className="setting-row">
            <span>{t('darkColor')}</span>
            <SegmentedControl value={palette} onValueChange={setPalette} items={[{ value: 'slate', label: t('slate') }, { value: 'night', label: t('night') }]} />
          </div>
          <div className="setting-row">
            <span>{t('readerChromeMode')}</span>
            <SegmentedControl value={appSettings.readerChrome} onValueChange={readerChrome => updateAppSettings({ readerChrome })} items={[{ value: 'click', label: t('chromeClick') }, { value: 'move', label: t('chromeMove') }]} />
          </div>
          <div className="setting-row">
            <span>{t('articleToc')}</span>
            <Switch checked={appSettings.readerToc} onCheckedChange={readerToc => updateAppSettings({ readerToc })} aria-label={t('articleToc')} />
          </div>
          <div className="setting-row">
            <span>{t('tocSide')}</span>
            <SegmentedControl value={appSettings.readerTocSide} onValueChange={readerTocSide => updateAppSettings({ readerTocSide })} items={[{ value: 'left', label: t('leftSide') }, { value: 'right', label: t('rightSide') }]} />
          </div>
        </div>
      </section>
      <form className="settings-section" onSubmit={save}>
        <div className="settings-section-head">
          <h2>{t('translationAI')}</h2>
          <p className="muted">{t('translationAIDesc')}</p>
        </div>
        <div className="settings-fields">
          <label>Base URL<Input value={settings.baseUrl || ''} onValueChange={v => setSettings({ ...settings, baseUrl: v })} placeholder="https://api.openai.com/v1" /></label>
          <label>Model<Input value={settings.model || ''} onValueChange={v => setSettings({ ...settings, model: v })} placeholder="gpt-4.1-mini" /></label>
          <label>API Key<Input type="password" value={apiKey} onValueChange={setApiKey} placeholder={settings.hasKey ? t('configuredKey') : 'sk-...'} />{settings.hasKey && <small>{t('keyPersisted')}</small>}</label>
        </div>
        <div className="form-actions"><Button variant="filled" type="submit">{t('save')}</Button>{message && <span>{message}</span>}</div>
      </form>
      <section className="settings-section">
        <div className="settings-section-head">
          <h2>{t('mcpAccess')}</h2>
          <p>{t('mcpAccessDesc')}</p>
        </div>
        <code className="mcp-url">{mcpUrl}</code>
        <details className="mcp-config">
          <summary>{t('mcpConfig')}</summary>
          <pre>{`{
  "mcpServers": {
    "longform": {
      "type": "http",
      "url": "${mcpUrl}",
      "headers": {
        "Authorization": "Bearer <login password>"
      }
    }
  }
}`}</pre>
        </details>
      </section>
    </Glass>
  </section>
}

function Reader({ id, onBack, refresh, dark, readerChrome, readerToc, readerTocSide, updateAppSettings }) {
  const { t } = useI18n()
  const [article, setArticle] = useState(null)
  const [progress, setProgress] = useState(0)
  const [panelOpen, setPanelOpen] = useState(false)
  const [activeAnchor, setActiveAnchor] = useState('')
  const [prefs, setPrefs] = useState(() => ({
    theme: 'auto', size: 19, width: 700, leading: 1.82, showProgress: false,
    ...JSON.parse(localStorage.getItem('reader-prefs-v2') || '{}')
  }))
  const scrollRef = useRef(null)
  const lastSaved = useRef({ progress: 0, at: Date.now() })
  const progressRef = useRef(0)
  const progressReady = useRef(false)
  const saveTimer = useRef(null)
  const cancelRestoreRef = useRef(null)
  const tocEntries = useMemo(() => !article ? [] : article.blocks.flatMap((block, index) => block.type === 'heading' && block.text ? [{
    anchor: block.anchor || `section-${index}`,
    text: plainText(block.text),
    level: Math.min(4, Math.max(1, block.level || 2)),
    index,
  }] : []), [article])
  const updateActiveToc = useCallback(() => {
    const el = scrollRef.current
    if (!el || tocEntries.length === 0) return
    const activationLine = el.getBoundingClientRect().top + 110
    let current = tocEntries[0].anchor
    for (const entry of tocEntries) {
      const node = document.getElementById(entry.anchor)
      if (!node) continue
      if (node.getBoundingClientRect().top <= activationLine) current = entry.anchor
      else break
    }
    setActiveAnchor(previous => previous === current ? previous : current)
  }, [tocEntries])
  const hideChromeTimer = useRef(null)
  const [chromeVisible, setChromeVisible] = useState(true)

  const showChrome = useCallback(() => {
    setChromeVisible(true)
    if (hideChromeTimer.current) clearTimeout(hideChromeTimer.current)
    hideChromeTimer.current = setTimeout(() => setChromeVisible(false), 2100)
  }, [])

  useEffect(() => {
    showChrome()
    return () => { if (hideChromeTimer.current) clearTimeout(hideChromeTimer.current) }
  }, [showChrome])

  useEffect(() => {
    if (panelOpen) {
      setChromeVisible(true)
      if (hideChromeTimer.current) clearTimeout(hideChromeTimer.current)
    } else {
      showChrome()
    }
  }, [panelOpen, showChrome])

  useEffect(() => {
    progressReady.current = false
    progressRef.current = 0
    lastSaved.current = { progress: 0, at: Date.now() }
    getArticle(id).then(r => {
      const saved = r.article.progress || 0
      setArticle(r.article)
      setProgress(saved)
      progressRef.current = saved
      lastSaved.current = { progress: saved, at: Date.now() }
      progressReady.current = true
    }).catch(console.error)
  }, [id])
  useEffect(() => { localStorage.setItem('reader-prefs-v2', JSON.stringify(prefs)) }, [prefs])
  useEffect(() => {
    updateActiveToc()
    const timer = setTimeout(updateActiveToc, 650)
    return () => clearTimeout(timer)
  }, [updateActiveToc])
  useEffect(() => {
    if (!article || !scrollRef.current) return
    const el = scrollRef.current
    let cancelled = false
    let timer = null
    const started = Date.now()
    const cancelRestore = () => { cancelled = true }
    cancelRestoreRef.current = cancelRestore
    const restore = () => {
      if (cancelled) return
      const max = el.scrollHeight - el.clientHeight
      if (max > 100 && article.progress > 0.02 && article.progress < 0.98) {
        const target = max * article.progress
        if (Math.abs(el.scrollTop - target) > 24) el.scrollTop = target
      }
      if (Date.now() - started < 4200) timer = setTimeout(restore, 240)
    }
    el.addEventListener('wheel', cancelRestore, { passive: true })
    el.addEventListener('touchmove', cancelRestore, { passive: true })
    timer = setTimeout(restore, 90)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      el.removeEventListener('wheel', cancelRestore)
      el.removeEventListener('touchmove', cancelRestore)
      cancelRestoreRef.current = null
    }
  }, [article])

  const flushProgress = useCallback((beacon = false) => {
    if (!progressReady.current) return
    const current = Math.max(0, Math.min(1, progressRef.current))
    const now = Date.now()
    const delta = Math.max(0, Math.round((now - lastSaved.current.at) / 1000))
    lastSaved.current = { progress: current, at: now }
    const input = { progress: current, position: String(Math.round(current * 100)), deltaSeconds: delta }
    if (beacon) saveProgressBeacon(id, input)
    else saveProgress(id, input).catch(console.error)
  }, [id])

  useEffect(() => { progressRef.current = progress }, [progress])

  useEffect(() => {
    if (!article) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => flushProgress(false), 900)
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [progress, article, flushProgress])

  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') flushProgress(true) }
    const pagehide = () => flushProgress(true)
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', pagehide)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', pagehide)
      if (saveTimer.current) clearTimeout(saveTimer.current)
      flushProgress(false)
    }
  }, [flushProgress])

  function onScroll(e) {
    const el = e.currentTarget
    const max = el.scrollHeight - el.clientHeight
    if (max > 100) {
      const next = Math.max(0, Math.min(1, el.scrollTop / max))
      progressRef.current = next
      setProgress(next)
    }
    updateActiveToc()
  }

  async function markFinished() {
    await updateArticle(id, { status: 'finished', progress: 1 })
    refresh(); onBack()
  }
  async function remove() {
    if (!confirm(t('confirmDelete'))) return
    await deleteArticle(id)
    refresh(); onBack()
  }

  if (!article) return <div className="reader-loading">{t('readerLoading')}</div>
  const jumpToHeading = anchor => {
    cancelRestoreRef.current?.()
    setActiveAnchor(anchor)
    document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const readerTheme = prefs.theme === 'auto' ? (dark ? 'ink' : 'paper') : prefs.theme
  const style = { '--reader-size': `${prefs.size}px`, '--reader-width': `${prefs.width}px`, '--reader-leading': prefs.leading }
  const chromeProps = readerChrome === 'move'
    ? { onMouseMove: showChrome, onTouchStart: showChrome }
    : { onClick: showChrome }
  return <div className={`reader-shell ${readerTheme}`} style={style} {...chromeProps}>
    {prefs.showProgress && <div className="reader-top"><i style={{ width: pct(progress) }} /></div>}
    {prefs.showProgress && <div className="reader-progress-float">{pct(progress)}</div>}
    <header className={`reader-bar ${chromeVisible || panelOpen ? '' : 'is-hidden'}`}>
      <Button icon={<ArrowLeft size={17} />} aria-label={t('backToLibrary')} onClick={onBack} />
      <div className="reader-actions">
        <Button icon={<Type size={17} />} aria-label={t('readingSettings')} aria-pressed={panelOpen} onClick={() => setPanelOpen(!panelOpen)} />
        <Button icon={<Check size={17} />} aria-label={t('markFinished')} onClick={markFinished} />
      </div>
    </header>
    {panelOpen && <Glass className="reader-panel">
      <label>{t('theme')}<SegmentedControl value={prefs.theme} onValueChange={theme => setPrefs({ ...prefs, theme })} items={[{ value: 'auto', label: t('follow') }, { value: 'paper', label: t('paper') }, { value: 'ink', label: t('ink') }]} /></label>
      <label>{t('fontSize')} <b>{prefs.size}</b><Slider min={17} max={23} value={prefs.size} onValueChange={size => setPrefs({ ...prefs, size })} /></label>
      <label>{t('width')} <b>{prefs.width}</b><Slider min={620} max={820} step={10} value={prefs.width} onValueChange={width => setPrefs({ ...prefs, width })} /></label>
      <label>{t('leading')} <b>{prefs.leading.toFixed(2)}</b><Slider min={1.55} max={2.05} step={0.01} value={prefs.leading} onValueChange={leading => setPrefs({ ...prefs, leading })} /></label>
      <div className="reader-switch-row"><span>{t('progressDisplay')}</span><Switch checked={prefs.showProgress} onCheckedChange={showProgress => setPrefs({ ...prefs, showProgress })} aria-label={t('showReadingProgress')} /></div>
      <div className="reader-switch-row"><span>{t('articleToc')}</span><Switch checked={readerToc} onCheckedChange={readerToc => updateAppSettings({ readerToc })} aria-label={t('articleToc')} /></div>
      <details className="danger-zone">
        <summary>{t('dangerZone')}</summary>
        <p>{t('deleteWarning')}</p>
        <Button size="sm" icon={<Trash2 size={14} />} destructive onClick={remove}>{t('deleteArticle')}</Button>
      </details>
    </Glass>}
    {readerToc && tocEntries.length > 1 && <aside className={`reader-toc toc-${readerTocSide}`} aria-label={t('tableOfContents')}>
      <span>{t('tableOfContents')}</span>
      <div>{tocEntries.map(entry => <button key={`${entry.anchor}-${entry.index}`} className={`toc-level-${entry.level} ${entry.anchor === activeAnchor ? 'is-active' : ''}`} onClick={() => jumpToHeading(entry.anchor)}>{entry.text}</button>)}</div>
    </aside>}
    <div className="reader-scroll" ref={scrollRef} onScroll={onScroll}>
      <article className="reader-content">
        <SelectionHelper article={article} refresh={refresh}>
          <header className="article-head">
            <div>{article.siteName || host(article.url)} {article.author && `· ${article.author}`} {article.publishedAt && `· ${article.publishedAt}`}</div>
            <h1>{article.title}</h1>
            {article.excerpt && <p>{article.excerpt}</p>}
          </header>
          {article.blocks.map((b, i) => <Block key={i} index={i} block={b} />)}
        </SelectionHelper>
      </article>
    </div>
  </div>
}

function plainText(text) {
  return (text || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim()
}

function mathHtml(tex, displayMode = false) {
  try {
    return { __html: katex.renderToString(tex, { displayMode, throwOnError: false, strict: 'ignore' }) }
  } catch {
    return { __html: tex }
  }
}

function pushLinks(out, text, keyPrefix) {
  const re = /\[([^\]]+)\]\(([^)]+)\)/g
  let last = 0
  let match
  let key = 0
  while ((match = re.exec(text || '')) !== null) {
    if (match.index > last) out.push((text || '').slice(last, match.index))
    const [, label, href] = match
    const internal = href.startsWith('#')
    out.push(<a key={`${keyPrefix}-l${key++}`} href={href} target={internal ? undefined : '_blank'} rel={internal ? undefined : 'noreferrer'}>{label}</a>)
    last = match.index + match[0].length
  }
  if (last < (text || '').length) out.push((text || '').slice(last))
}

function inlineText(text) {
  const out = []
  const source = text || ''
  const mathRe = /\$([^$\n]+)\$/g
  let last = 0
  let match
  let key = 0
  while ((match = mathRe.exec(source)) !== null) {
    if (match.index > last) pushLinks(out, source.slice(last, match.index), `t${key}`)
    out.push(<span key={`m${key++}`} className="math-inline" dangerouslySetInnerHTML={mathHtml(match[1])} />)
    last = match.index + match[0].length
  }
  if (last < source.length) pushLinks(out, source.slice(last), `t${key}`)
  return out.length ? out : text
}

function MathBlock({ text }) {
  const lines = (text || '').split('\n').map(x => x.trim()).filter(Boolean)
  return <div className="math-block">{lines.map((line, i) => <div key={i} dangerouslySetInnerHTML={mathHtml(line, true)} />)}</div>
}

function Block({ block, index }) {
  const { t } = useI18n()
  switch (block.type) {
    case 'heading': {
      const Tag = `h${Math.min(4, Math.max(1, block.level || 2))}`
      return <Tag id={block.anchor || `section-${index}`}>{inlineText(block.text)}</Tag>
    }
    case 'quote': return <blockquote id={block.anchor || undefined}>{inlineText(block.text)}</blockquote>
    case 'list': return <ul id={block.anchor || undefined}>{(block.items || []).map((x, i) => <li key={i}>{inlineText(x)}</li>)}</ul>
    case 'image': return <figure><img src={block.url} alt={block.alt || ''} loading="lazy"/>{(block.caption || block.alt) && <figcaption>{block.caption || block.alt}</figcaption>}</figure>
    case 'audio': return <figure className="audio-block"><audio controls preload="none" src={block.url} /><figcaption>{block.caption || block.alt || t('audioClip')}</figcaption></figure>
    case 'video': return <figure className="video-block"><video controls playsInline preload="metadata" src={block.url} poster={block.variant || undefined} /><figcaption>{block.caption || block.alt}</figcaption></figure>
    case 'table': return <figure className="table-block"><div><table><tbody>{(block.rows || []).map((row, i) => <tr key={i}>{row.map((cell, j) => i === 0 ? <th key={j}>{inlineText(cell)}</th> : <td key={j}>{inlineText(cell)}</td>)}</tr>)}</tbody></table></div>{block.caption && <figcaption>{block.caption}</figcaption>}</figure>
    case 'interactive':
    case 'timeline':
    case 'chart': return <InteractiveBlock block={block} />
    case 'math': return <MathBlock text={block.text} />
    case 'code': return <pre><code>{block.text}</code></pre>
    case 'divider': return <hr/>
    default: return <p id={block.anchor || undefined}>{inlineText(block.text)}</p>
  }
}

function InteractiveBlock({ block }) {
  const { t } = useI18n()
  const kind = block.type === 'timeline' ? t('timeline') : block.type === 'chart' ? t('chart') : t('interactiveDemo')
  if (block.type === 'chart') {
    const rows = (block.items || []).map(item => {
      const [label, value, count] = item.split('|').map(x => x.trim())
      return { label: label || item, value: Number.parseFloat(value) || 0, count }
    }).filter(row => row.label)
    const max = Math.max(...rows.map(row => row.value), 1)
    return <section className="interactive-block chart-block">
      <header><span>{kind}</span><strong>{block.text}</strong></header>
      <div className="chart-rows">
        {rows.map((row, i) => <div className="chart-row" key={i}>
          <span>{row.label}</span>
          <i><em style={{ width: `${Math.max(3, row.value / max * 100)}%` }} /></i>
          <b>{row.count ? `${row.value}% · ${row.count}` : `${row.value}%`}</b>
        </div>)}
      </div>
      {block.caption && <p>{block.caption}</p>}
    </section>
  }
  if (block.type === 'timeline') {
    return <section className="interactive-block timeline-block">
      <header><span>{kind}</span><strong>{block.text}</strong></header>
      <ol>{(block.items || []).map((item, i) => <li key={i}>{item}</li>)}</ol>
      {block.caption && <p>{block.caption}</p>}
    </section>
  }
  return <details className="interactive-block">
    <summary><span>{kind}</span><strong>{block.text}</strong></summary>
    {(block.items || []).length > 0 && <ul>{(block.items || []).map((item, i) => <li key={i}>{item}</li>)}</ul>}
    {block.caption && <p>{block.caption}</p>}
  </details>
}

function SelectionHelper({ article, refresh, children }) {
  const { t } = useI18n()
  const [sel, setSel] = useState(null)
  const [meaning, setMeaning] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const translationRequest = useRef(0)

  function capture() {
    setTimeout(() => {
      const s = window.getSelection()
      const text = s?.toString().trim()
      if (!text || text.length < 2 || text.length > 1200) { setSel(null); return }
      const range = s.getRangeAt(0)
      const rect = range.getBoundingClientRect()
      const container = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement
      const context = container?.textContent?.slice(0, 500) || ''
      const width = Math.min(342, window.innerWidth - 28)
      const x = Math.min(Math.max(rect.left + rect.width / 2, width / 2 + 14), window.innerWidth - width / 2 - 14)
      const above = rect.top > 260
      const next = { text, context, x, y: above ? rect.top - 10 : rect.bottom + 10, placement: above ? 'above' : 'below', width }
      const request = ++translationRequest.current
      setSel(next)
      setMeaning(''); setNote(''); setBusy(true)
      translateText({ text, context }).then(res => {
        if (translationRequest.current === request) setMeaning(res.meaning)
      }).catch(e => {
        if (translationRequest.current === request) setNote(t('manualTranslation'))
      }).finally(() => {
        if (translationRequest.current === request) setBusy(false)
      })
    }, 10)
  }
  async function save() {
    await addVocabulary({ term: sel.text, meaning, context: sel.context, articleId: article.id })
    setNote(t('addedWords')); refresh()
  }
  return <div onMouseUp={capture} className="selection-root">
    {children}
    {sel && <Glass className={`selection-pop ${sel.placement}`} style={{ left: sel.x, top: sel.y, width: sel.width }} onMouseUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <div className="selection-pop-head">
        <span>Words Book</span>
        <button className="selection-close" aria-label={t('close')} onClick={() => setSel(null)}><X size={14} strokeWidth={2.3}/></button>
      </div>
      <strong className="selection-term">{sel.text}</strong>
      <textarea value={meaning} onChange={e => setMeaning(e.target.value)} placeholder={busy ? t('translatingPlaceholder') : t('meaningPlaceholder')} />
      <div className="selection-pop-footer">
        <span>{busy ? t('translating') : (note || t('editableMeaning'))}</span>
        <Button size="sm" tint icon={<Bookmark size={14}/>} onClick={save}>{t('saveShort')}</Button>
      </div>
    </Glass>}
  </div>
}

function host(url) { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'article' } }

createRoot(document.getElementById('root')).render(<App />)

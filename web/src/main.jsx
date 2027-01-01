import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, BookOpen, Bookmark, Check, Gauge, LibraryBig, Moon, NotebookPen, Settings, SunMedium, Trash2, Type } from 'lucide-react'
import { Button, Glass, Input, SegmentedControl, Slider, Switch, TabBar } from 'glisse'
import 'glisse/styles.css'
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import { fmtDate, pct, words } from './api.js'
import { addVocabulary, deleteArticle, getAISettings, getArticle, getLibrary, getStats, getVocabulary, saveAISettings, saveProgress, translateText, updateArticle } from './bridge.js'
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

function App() {
  const [view, setView] = useState('library')
  const [articleId, setArticleId] = useState(null)
  const [articles, setArticles] = useState([])
  const [stats, setStats] = useState(null)
  const [vocabulary, setVocabulary] = useState([])
  const [dark, setDark, palette, setPalette] = useDarkMode()

  const refresh = useCallback(async () => {
    const [library, statRes, vocabRes] = await Promise.all([getLibrary(), getStats(), getVocabulary()])
    setArticles(library.articles || [])
    setStats(statRes.stats)
    setVocabulary(vocabRes.vocabulary || [])
  }, [])

  useEffect(() => { refresh().catch(console.error) }, [refresh])

  const openArticle = (id) => { setArticleId(id); setView('reader') }
  const navItems = [
    { value: 'library', label: '书库', icon: <LibraryBig /> },
    { value: 'dashboard', label: '进度', icon: <Gauge /> },
    { value: 'vocabulary', label: 'Words', icon: <NotebookPen /> },
    { value: 'settings', label: '设置', icon: <Settings /> },
  ]

  if (view === 'reader') {
    return <Reader id={articleId} dark={dark} onBack={() => { setView('library'); refresh() }} refresh={refresh} />
  }

  return <div className="app-shell">
    <div className="ambient" aria-hidden="true" />
    <header className="app-chrome">
      <button className="wordmark" onClick={() => setView('library')}>Longform</button>
      <button className="theme-toggle" onClick={() => setDark(!dark)} aria-label={dark ? '切换到浅色模式' : '切换到暗色模式'}>
        {dark ? <SunMedium size={17} /> : <Moon size={17} />}
      </button>
    </header>
    <main className="app-screen">
      {view === 'library' && <LibraryView articles={articles} openArticle={openArticle} />}
      {view === 'dashboard' && <Dashboard stats={stats} articles={articles} openArticle={openArticle} />}
      {view === 'vocabulary' && <VocabularyView vocabulary={vocabulary} articles={articles} />}
      {view === 'settings' && <SettingsView dark={dark} setDark={setDark} palette={palette} setPalette={setPalette} />}
    </main>
    <nav className="bottom-dock" aria-label="主导航">
      <TabBar items={navItems} value={view} onValueChange={setView} />
    </nav>
  </div>
}

function LibraryView({ articles, openArticle }) {
  const visible = articles.filter(a => a.status !== 'archived')
  const totalWords = visible.reduce((sum, a) => sum + (a.wordCount || 0), 0)
  return <section className="view library-view">
    <header className="view-head">
      <div>
        <h1>书库</h1>
        <p>{visible.length ? `${visible.length} 篇 · ${words(totalWords)} words` : '等待 agent 通过 MCP 放入文章'}</p>
      </div>
    </header>
    {visible.length === 0 ? <EmptyLibrary /> : <div className="article-list">
      {visible.map(a => <button className="quiet-article" key={a.id} onClick={() => openArticle(a.id)}>
        <span className="quiet-article-main">
          <strong>{a.title}</strong>
          {a.excerpt && <span className="quiet-excerpt">{a.excerpt}</span>}
          <small>{a.siteName || host(a.url)} · {words(a.wordCount)} words · {fmtDate(a.createdAt)}</small>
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
  return <Glass className="empty-glass">
    <BookOpen size={24} strokeWidth={1.6} />
    <h2>书库还是空的</h2>
    <p>让你的 agent 连接 Longform 的 MCP endpoint，主动把文章整理后放进来。这里不需要手动粘贴链接。</p>
  </Glass>
}

function Dashboard({ stats, articles, openArticle }) {
  const active = articles.filter(a => a.status === 'reading' || (a.progress > 0 && a.status !== 'finished')).slice(0, 6)
  const finished = articles.filter(a => a.status === 'finished').slice(0, 4)
  return <section className="view dashboard-view">
    <header className="view-head">
      <div>
        <h1>进度</h1>
        <p>{stats ? `${stats.readingMinutes} 分钟 · ${words(stats.wordsRead)} words 已读` : '正在读取'}</p>
      </div>
    </header>
    <div className="quiet-stats">
      <Metric label="文章" value={stats?.articleCount ?? 0} />
      <Metric label="在读" value={stats?.readingCount ?? 0} />
      <Metric label="读完" value={stats?.finishedCount ?? 0} />
      <Metric label="Words" value={stats?.vocabularyCount ?? 0} />
    </div>
    <section className="quiet-section">
      <h2>继续读</h2>
      {active.length === 0 && <p className="muted">没有进行中的文章。</p>}
      {active.map(a => <button className="reading-row" key={a.id} onClick={() => openArticle(a.id)}>
        <span>{a.title}</span>
        <b>{pct(a.progress)}</b>
        <i><em style={{ width: pct(a.progress) }} /></i>
      </button>)}
    </section>
    {finished.length > 0 && <section className="quiet-section">
      <h2>最近读完</h2>
      {finished.map(a => <button className="finished-row" key={a.id} onClick={() => openArticle(a.id)}>
        <span>{a.title}</span><small>{fmtDate(a.lastReadAt || a.updatedAt)}</small>
      </button>)}
    </section>}
  </section>
}

function Metric({ label, value }) {
  return <div className="metric"><b>{value}</b><span>{label}</span></div>
}

function VocabularyView({ vocabulary, articles }) {
  const articleMap = useMemo(() => Object.fromEntries(articles.map(a => [a.id, a.title])), [articles])
  return <section className="view vocab-view">
    <header className="view-head">
      <div>
        <h1>Words Book</h1>
        <p>{vocabulary.length ? `${vocabulary.length} 条，保留原来的语境` : '阅读时收藏单词、短语和句子'}</p>
      </div>
    </header>
    {vocabulary.length === 0 ? <Glass className="empty-glass"><NotebookPen size={24} strokeWidth={1.6}/><h2>Words Book 还是空的</h2><p>在阅读页选中任意英文片段，翻译或写下自己的理解后收藏。</p></Glass> : <div className="words-list">
      {vocabulary.map(v => <article className="word-entry" key={v.id}>
        <h2>{v.term}</h2>
        <p>{v.meaning || '还没有释义'}</p>
        {v.context && <blockquote>{v.context}</blockquote>}
        <small>{articleMap[v.articleId] || '手动添加'} · {fmtDate(v.createdAt)}</small>
      </article>)}
    </div>}
  </section>
}

function SettingsView({ dark, setDark, palette, setPalette }) {
  const [settings, setSettings] = useState({ baseUrl: '', model: '', hasKey: false })
  const [apiKey, setApiKey] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => { getAISettings().then(r => setSettings(r.settings)).catch(e => setMessage(e.message)) }, [])
  async function save(e) {
    e.preventDefault()
    const res = await saveAISettings({ ...settings, apiKey })
    setSettings(res.settings); setApiKey(''); setMessage('已保存')
  }
  const mcpUrl = `${location.origin}/mcp`
  return <section className="view settings-view">
    <header className="view-head">
      <div>
        <h1>设置</h1>
        <p>外观、翻译和 MCP 接入</p>
      </div>
    </header>
    <div className="settings-stack">
      <Glass className="settings-panel">
        <h2>外观</h2>
        <div className="setting-row">
          <span>暗色模式</span>
          <SegmentedControl value={dark ? 'dark' : 'light'} onValueChange={v => setDark(v === 'dark')} items={[{ value: 'light', label: '浅色' }, { value: 'dark', label: '暗色' }]} />
        </div>
        <div className="setting-row">
          <span>暗色颜色</span>
          <SegmentedControl value={palette} onValueChange={setPalette} items={[{ value: 'slate', label: '灰蓝' }, { value: 'night', label: '夜蓝' }]} />
        </div>
      </Glass>
      <form className="settings-panel-form" onSubmit={save}>
        <Glass className="settings-panel">
          <h2>阅读翻译 AI</h2>
          <p className="muted">只用于划词翻译，不参与文章导入。</p>
          <label>Base URL<Input value={settings.baseUrl || ''} onValueChange={v => setSettings({ ...settings, baseUrl: v })} placeholder="https://api.openai.com/v1" /></label>
          <label>Model<Input value={settings.model || ''} onValueChange={v => setSettings({ ...settings, model: v })} placeholder="gpt-4.1-mini" /></label>
          <label>API Key<Input type="password" value={apiKey} onValueChange={setApiKey} placeholder={settings.hasKey ? '已配置，输入可替换' : 'sk-...'} /></label>
          <div className="form-actions"><Button variant="filled" type="submit">保存</Button>{message && <span>{message}</span>}</div>
        </Glass>
      </form>
      <Glass className="settings-panel mcp-panel">
        <h2>MCP 接入</h2>
        <p>外部 agent 使用这个 endpoint 主动导入文章：</p>
        <code>{mcpUrl}</code>
        <pre>{`{
  "mcpServers": {
    "longform": {
      "type": "http",
      "url": "${mcpUrl}"
    }
  }
}`}</pre>
      </Glass>
    </div>
  </section>
}

function Reader({ id, onBack, refresh, dark }) {
  const [article, setArticle] = useState(null)
  const [progress, setProgress] = useState(0)
  const [panelOpen, setPanelOpen] = useState(false)
  const [prefs, setPrefs] = useState(() => ({
    theme: 'auto', size: 19, width: 700, leading: 1.82, showProgress: false,
    ...JSON.parse(localStorage.getItem('reader-prefs-v2') || '{}')
  }))
  const scrollRef = useRef(null)
  const lastSaved = useRef({ progress: 0, at: Date.now() })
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
    getArticle(id).then(r => { setArticle(r.article); setProgress(r.article.progress || 0) }).catch(console.error)
  }, [id])
  useEffect(() => { localStorage.setItem('reader-prefs-v2', JSON.stringify(prefs)) }, [prefs])
  useEffect(() => {
    if (!article || !scrollRef.current) return
    const timer = setTimeout(() => {
      const el = scrollRef.current
      const max = el.scrollHeight - el.clientHeight
      if (max > 100 && article.progress > 0.02 && article.progress < 0.98) el.scrollTop = max * article.progress
    }, 120)
    return () => clearTimeout(timer)
  }, [article])

  useEffect(() => {
    if (!article) return
    const timer = setTimeout(() => {
      const now = Date.now()
      const delta = Math.max(1, Math.round((now - lastSaved.current.at) / 1000))
      lastSaved.current = { progress, at: now }
      saveProgress(id, { progress, position: String(Math.round(progress * 100)), deltaSeconds: delta }).catch(console.error)
    }, 1200)
    return () => clearTimeout(timer)
  }, [progress, article, id])

  function onScroll(e) {
    const el = e.currentTarget
    const max = el.scrollHeight - el.clientHeight
    if (max > 100) setProgress(Math.max(0, Math.min(1, el.scrollTop / max)))
  }

  async function markFinished() {
    await updateArticle(id, { status: 'finished', progress: 1 })
    refresh(); onBack()
  }
  async function remove() {
    if (!confirm('删除这篇文章？')) return
    await deleteArticle(id)
    refresh(); onBack()
  }

  if (!article) return <div className="reader-loading">正在打开文章…</div>
  const readerTheme = prefs.theme === 'auto' ? (dark ? 'ink' : 'paper') : prefs.theme
  const style = { '--reader-size': `${prefs.size}px`, '--reader-width': `${prefs.width}px`, '--reader-leading': prefs.leading }
  return <div className={`reader-shell ${readerTheme}`} style={style} onMouseMove={showChrome} onTouchStart={showChrome}>
    {prefs.showProgress && <div className="reader-top"><i style={{ width: pct(progress) }} /></div>}
    <header className={`reader-bar ${chromeVisible || panelOpen ? '' : 'is-hidden'}`}>
      <Button icon={<ArrowLeft size={17} />} aria-label="返回书库" onClick={onBack} />
      <div className="reader-actions">
        {prefs.showProgress && <span className="reader-percent">{pct(progress)}</span>}
        <Button icon={<Type size={17} />} aria-label="阅读设置" aria-pressed={panelOpen} onClick={() => setPanelOpen(!panelOpen)} />
        <Button icon={<Check size={17} />} aria-label="标记读完" onClick={markFinished} />
      </div>
    </header>
    {panelOpen && <Glass className="reader-panel">
      <label>主题<SegmentedControl value={prefs.theme} onValueChange={theme => setPrefs({ ...prefs, theme })} items={[{ value: 'auto', label: '跟随' }, { value: 'paper', label: '纸面' }, { value: 'ink', label: '墨色' }]} /></label>
      <label>字号 <b>{prefs.size}</b><Slider min={17} max={23} value={prefs.size} onValueChange={size => setPrefs({ ...prefs, size })} /></label>
      <label>宽度 <b>{prefs.width}</b><Slider min={620} max={820} step={10} value={prefs.width} onValueChange={width => setPrefs({ ...prefs, width })} /></label>
      <label>行距 <b>{prefs.leading.toFixed(2)}</b><Slider min={1.55} max={2.05} step={0.01} value={prefs.leading} onValueChange={leading => setPrefs({ ...prefs, leading })} /></label>
      <div className="reader-switch-row"><span>进度显示</span><Switch checked={prefs.showProgress} onCheckedChange={showProgress => setPrefs({ ...prefs, showProgress })} aria-label="显示阅读进度" /></div>
      <details className="danger-zone">
        <summary>危险操作</summary>
        <p>删除后会从书库和阅读进度中移除。</p>
        <Button size="sm" icon={<Trash2 size={14} />} destructive onClick={remove}>删除文章</Button>
      </details>
    </Glass>}
    <div className="reader-scroll" ref={scrollRef} onScroll={onScroll}>
      <article className="reader-content">
        <header className="article-head">
          <div>{article.siteName || host(article.url)} {article.author && `· ${article.author}`} {article.publishedAt && `· ${article.publishedAt}`}</div>
          <h1>{article.title}</h1>
          {article.excerpt && <p>{article.excerpt}</p>}
        </header>
        <SelectionHelper article={article} refresh={refresh}>
          {article.blocks.map((b, i) => <Block key={i} block={b} />)}
        </SelectionHelper>
      </article>
    </div>
  </div>
}

function Block({ block }) {
  switch (block.type) {
    case 'heading': {
      const Tag = `h${Math.min(4, Math.max(1, block.level || 2))}`
      return <Tag>{block.text}</Tag>
    }
    case 'quote': return <blockquote>{block.text}</blockquote>
    case 'list': return <ul>{block.items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    case 'image': return <figure><img src={block.url} alt={block.alt || ''} loading="lazy"/>{(block.caption || block.alt) && <figcaption>{block.caption || block.alt}</figcaption>}</figure>
    case 'code': return <pre><code>{block.text}</code></pre>
    case 'divider': return <hr/>
    default: return <p>{block.text}</p>
  }
}

function SelectionHelper({ article, refresh, children }) {
  const [sel, setSel] = useState(null)
  const [meaning, setMeaning] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  function capture() {
    setTimeout(() => {
      const s = window.getSelection()
      const text = s?.toString().trim()
      if (!text || text.length < 2 || text.length > 1200) { setSel(null); return }
      const range = s.getRangeAt(0)
      const rect = range.getBoundingClientRect()
      const context = range.commonAncestorContainer.parentElement?.textContent?.slice(0, 500) || ''
      setSel({ text, context, x: rect.left + rect.width / 2, y: rect.top })
      setMeaning(''); setNote('')
    }, 10)
  }
  async function translate() {
    setBusy(true)
    try {
      const res = await translateText({ text: sel.text, context: sel.context })
      setMeaning(res.meaning)
    } catch (e) { setNote(e.message) } finally { setBusy(false) }
  }
  async function save() {
    await addVocabulary({ term: sel.text, meaning, context: sel.context, articleId: article.id })
    setNote('已加入 Words Book'); refresh()
  }
  return <div onMouseUp={capture} className="selection-root">
    {children}
    {sel && <Glass className="selection-pop" style={{ left: sel.x, top: Math.max(74, sel.y - 12) }}>
      <div className="selection-actions">
        <Button size="sm" onClick={translate}>{busy ? '翻译中' : '翻译'}</Button>
        <Button size="sm" icon={<Bookmark size={14}/>} onClick={save}>收藏</Button>
        <Button size="sm" aria-label="关闭" onClick={() => setSel(null)}>×</Button>
      </div>
      <div className="translation"><b>{sel.text}</b><textarea value={meaning} onChange={e => setMeaning(e.target.value)} placeholder="翻译或手动写释义"/><small>{note}</small></div>
    </Glass>}
  </div>
}

function host(url) { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'article' } }

createRoot(document.getElementById('root')).render(<App />)

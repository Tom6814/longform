import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Bookmark, CheckCircle2, Plus, Trash2 } from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/newsreader'
import { fmtDate, pct, words } from './api.js'
import { addVocabulary, createImport, deleteArticle, desktop, getAISettings, getArticle, getJob, getJobs, getLibrary, getStats, getVocabulary, saveAISettings, saveProgress, translateText, updateArticle } from './bridge.js'
import './styles.css'

function App() {
  const [view, setView] = useState('library')
  const [articleId, setArticleId] = useState(null)
  const [articles, setArticles] = useState([])
  const [stats, setStats] = useState(null)
  const [vocabulary, setVocabulary] = useState([])

  const refresh = useCallback(async () => {
    const [library, statRes, vocabRes] = await Promise.all([getLibrary(), getStats(), getVocabulary()])
    setArticles(library.articles || [])
    setStats(statRes.stats)
    setVocabulary(vocabRes.vocabulary || [])
  }, [])

  useEffect(() => { refresh().catch(console.error) }, [refresh])

  const openArticle = (id) => { setArticleId(id); setView('reader') }
  const nav = [['library', '书库'], ['dashboard', '进度'], ['vocabulary', 'Words Book'], ['settings', '设置']]

  if (view === 'reader') {
    return <Reader id={articleId} onBack={() => { setView('library'); refresh() }} refresh={refresh} />
  }

  return <div className="app-shell">
    <header className="titlebar">
      <button className="wordmark" onClick={() => setView('library')}>Longform</button>
      <nav className="top-nav" aria-label="Main navigation">
        {nav.map(([key, label]) => <button key={key} className={view === key ? 'active' : ''} onClick={() => setView(key)}>{label}</button>)}
      </nav>
      <span className="runtime-note">{desktop ? 'MyGo' : 'HTTP'}</span>
    </header>
    <main className="workspace">
      {view === 'library' && <LibraryView articles={articles} refresh={refresh} openArticle={openArticle} />}
      {view === 'dashboard' && <Dashboard stats={stats} articles={articles} openArticle={openArticle} />}
      {view === 'vocabulary' && <VocabularyView vocabulary={vocabulary} articles={articles} />}
      {view === 'settings' && <SettingsView />}
    </main>
  </div>
}

function LibraryView({ articles, refresh, openArticle }) {
  const [filter, setFilter] = useState('all')
  const visible = articles.filter(a => filter === 'all' ? a.status !== 'archived' : a.status === filter)
  return <section className="page library-page">
    <div className="section-head">
      <h1>阅读库</h1>
      <p>长文和英文文章在这里排队、沉淀、继续读。导入工作交给连接 MCP 的外部 agent。</p>
    </div>
    <AddArticle refresh={refresh} openArticle={openArticle} />
    <div className="library-tools">
      <div className="segmented" role="tablist" aria-label="文章状态筛选">
        {[['all', '全部'], ['unread', '未读'], ['reading', '在读'], ['finished', '读完'], ['archived', '归档']].map(([key, label]) =>
          <button key={key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{label}</button>)}
      </div>
      <ImportQueue />
    </div>
    <div className="article-index">
      {visible.length === 0 && <EmptyLibrary />}
      {visible.map(a => <button className="article-row" key={a.id} onClick={() => openArticle(a.id)}>
        <span className="article-copy">
          <span className="article-meta">{a.siteName || host(a.url)} · {words(a.wordCount)} words · {statusText(a.status)}</span>
          <strong>{a.title}</strong>
          {a.excerpt && <span className="excerpt">{a.excerpt}</span>}
        </span>
        <span className="article-side">
          <b>{pct(a.progress)}</b>
          <i><em style={{ width: pct(a.progress) }} /></i>
        </span>
      </button>)}
    </div>
  </section>
}

function AddArticle({ refresh, openArticle }) {
  const [url, setUrl] = useState('')
  const [job, setJob] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!job || ['completed', 'failed'].includes(job.status)) return
    const timer = setInterval(async () => {
      try {
        const res = await getJob(job.id)
        setJob(res.job)
        if (res.job.status === 'completed') refresh()
      } catch (e) { console.error(e) }
    }, 2200)
    return () => clearInterval(timer)
  }, [job, refresh])

  async function submit(e) {
    e.preventDefault()
    if (!url.trim()) return
    setBusy(true); setError('')
    try {
      const res = await createImport(url.trim())
      setJob(res.job); setUrl('')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return <div className="add-panel">
    <form onSubmit={submit}>
      <Plus size={18} aria-hidden="true" />
      <input value={url} onChange={e => setUrl(e.target.value)} placeholder="粘贴文章链接，排队等待 MCP agent 导入" aria-label="文章链接" />
      <button disabled={busy || !url.trim()}>{busy ? '排队中' : '添加文章'}</button>
    </form>
    {error && <p className="error">{error}</p>}
    {job && <div className={`job-line ${job.status}`}>
      <span>{statusText(job.status)}</span>
      <b>{host(job.url)}</b>
      {job.articleId && <button onClick={() => openArticle(job.articleId)}>打开文章</button>}
      {job.error && <p className="error">{job.error}</p>}
      {job.logs?.length > 0 && <pre>{job.logs.slice(-3).join('\n')}</pre>}
    </div>}
  </div>
}

function ImportQueue() {
  const [jobs, setJobs] = useState([])
  useEffect(() => {
    let stop = false
    async function load() {
      try {
        const res = await getJobs()
        if (!stop) setJobs((res.jobs || []).slice(-3).reverse())
      } catch {}
    }
    load(); const t = setInterval(load, 5000)
    return () => { stop = true; clearInterval(t) }
  }, [])
  const active = jobs.filter(j => ['queued', 'running', 'failed'].includes(j.status))
  if (!active.length) return null
  return <div className="queue-list" aria-label="导入队列">
    {active.map(j => <div key={j.id} className={j.status}><span>{statusText(j.status)}</span><b>{host(j.url)}</b></div>)}
  </div>
}

function EmptyLibrary() {
  return <div className="empty-state">
    <h2>书库还是空的</h2>
    <p>粘贴一个链接排队，然后让外部 agent 连接 /mcp，认领任务、抓取网页并写回结构化文章。</p>
  </div>
}

function Dashboard({ stats, articles, openArticle }) {
  const active = articles.filter(a => a.status === 'reading' || (a.progress > 0 && a.status !== 'finished')).slice(0, 6)
  const recent = articles.slice(0, 6)
  return <section className="page dashboard-page">
    <div className="section-head">
      <h1>阅读节奏</h1>
      <p>只看对继续阅读有用的数字。</p>
    </div>
    <div className="metric-table">
      <Metric label="文章" value={stats?.articleCount ?? 0} />
      <Metric label="在读" value={stats?.readingCount ?? 0} />
      <Metric label="读完" value={stats?.finishedCount ?? 0} />
      <Metric label="已读词数" value={words(stats?.wordsRead ?? 0)} />
      <Metric label="阅读分钟" value={stats?.readingMinutes ?? 0} />
      <Metric label="Words" value={stats?.vocabularyCount ?? 0} />
    </div>
    <div className="dash-columns">
      <section>
        <h2>正在读</h2>
        {active.length === 0 && <p className="muted">还没有进行中的文章。</p>}
        {active.map(a => <button className="dash-article" key={a.id} onClick={() => openArticle(a.id)}>
          <span>{a.title}</span><b>{pct(a.progress)}</b><i><em style={{ width: pct(a.progress) }} /></i>
        </button>)}
      </section>
      <section>
        <h2>最近入库</h2>
        {recent.map(a => <button className="recent-row" key={a.id} onClick={() => openArticle(a.id)}>
          <span>{a.title}</span><small>{fmtDate(a.createdAt)} · {words(a.wordCount)} words</small>
        </button>)}
      </section>
    </div>
  </section>
}

function Metric({ label, value }) {
  return <div className="metric"><span>{label}</span><b>{value}</b></div>
}

function VocabularyView({ vocabulary, articles }) {
  const articleMap = useMemo(() => Object.fromEntries(articles.map(a => [a.id, a.title])), [articles])
  return <section className="page vocab-page">
    <div className="section-head">
      <h1>Words Book</h1>
      <p>阅读时收藏的单词、短语和句子，保留原来的语境。</p>
    </div>
    {vocabulary.length === 0 && <div className="empty-state"><h2>Words Book 还是空的</h2><p>在阅读页选中任意英文片段，翻译或手动写释义后即可收藏。</p></div>}
    <div className="vocab-list">
      {vocabulary.map(v => <div className="vocab-item" key={v.id}>
        <div className="vocab-head"><h2>{v.term}</h2><small>{fmtDate(v.createdAt)}</small></div>
        <p>{v.meaning || '还没有释义'}</p>
        {v.context && <blockquote>{v.context}</blockquote>}
        <small>{articleMap[v.articleId] || '手动添加'}</small>
      </div>)}
    </div>
  </section>
}

function SettingsView() {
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
  return <section className="page settings-page">
    <div className="section-head">
      <h1>设置</h1>
      <p>翻译服务和 MCP 接入方式。</p>
    </div>
    <div className="settings-grid">
      <form className="settings-section" onSubmit={save}>
        <h2>阅读翻译 AI</h2>
        <p className="muted">只用于划词翻译。文章导入不依赖内部 agent loop。</p>
        <label>Base URL<input value={settings.baseUrl || ''} onChange={e => setSettings({ ...settings, baseUrl: e.target.value })} placeholder="https://api.openai.com/v1" /></label>
        <label>Model<input value={settings.model || ''} onChange={e => setSettings({ ...settings, model: e.target.value })} placeholder="gpt-4.1-mini" /></label>
        <label>API Key<input value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder={settings.hasKey ? '已配置，输入可替换' : 'sk-...'} type="password" /></label>
        <button>保存</button>{message && <span className="save-note">{message}</span>}
      </form>
      <div className="settings-section mcp-section">
        <h2>MCP 接入</h2>
        <p>外部 agent 的 endpoint：</p><code>{mcpUrl}</code>
        <p className="muted">如果服务器设置了 LONGFORM_MCP_TOKEN，客户端需要 Bearer token。</p>
        <pre>{`{
  "mcpServers": {
    "longform": {
      "type": "http",
      "url": "${mcpUrl}"
    }
  }
}`}</pre>
        <h3>导入闭环</h3>
        <ol>
          <li>网页添加 URL，生成 queued request</li>
          <li>agent 用 MCP 认领任务</li>
          <li>调用 fetch_page 或 render_page</li>
          <li>put_article 写回结构化正文</li>
          <li>complete_import_request 完成任务</li>
        </ol>
      </div>
    </div>
  </section>
}

function Reader({ id, onBack, refresh }) {
  const [article, setArticle] = useState(null)
  const [progress, setProgress] = useState(0)
  const [prefs, setPrefs] = useState(() => JSON.parse(localStorage.getItem('reader-prefs') || '{"theme":"paper","size":19,"width":720,"leading":1.82}'))
  const scrollRef = useRef(null)
  const lastSaved = useRef({ progress: 0, at: Date.now() })

  useEffect(() => {
    getArticle(id).then(r => { setArticle(r.article); setProgress(r.article.progress || 0) }).catch(console.error)
  }, [id])
  useEffect(() => { localStorage.setItem('reader-prefs', JSON.stringify(prefs)) }, [prefs])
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
  const style = { '--reader-size': `${prefs.size}px`, '--reader-width': `${prefs.width}px`, '--reader-leading': prefs.leading }
  return <div className={`reader-shell ${prefs.theme}`} style={style}>
    <div className="reader-top"><i style={{ width: pct(progress) }} /></div>
    <header className="reader-bar titlebar-drag">
      <button className="back-button" onClick={onBack}><ArrowLeft size={17}/>书库</button>
      <div className="reader-controls">
        <select value={prefs.theme} onChange={e => setPrefs({ ...prefs, theme: e.target.value })} aria-label="阅读主题"><option value="paper">纸面</option><option value="ink">墨色</option></select>
        <label>字号<input type="range" min="17" max="23" value={prefs.size} onChange={e => setPrefs({ ...prefs, size: Number(e.target.value) })}/></label>
        <label>宽度<input type="range" min="620" max="860" step="10" value={prefs.width} onChange={e => setPrefs({ ...prefs, width: Number(e.target.value) })}/></label>
        <label>行距<input type="range" min="1.55" max="2.05" step="0.01" value={prefs.leading} onChange={e => setPrefs({ ...prefs, leading: Number(e.target.value) })}/></label>
        <button onClick={markFinished}><CheckCircle2 size={16}/>读完</button>
        <button className="danger" onClick={remove} aria-label="删除文章"><Trash2 size={16}/></button>
      </div>
    </header>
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
      if (!text || text.length < 2 || text.length > 500) { setSel(null); return }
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
    {sel && <div className="selection-pop" style={{ left: sel.x, top: Math.max(70, sel.y - 12) }}>
      <button onClick={translate}>{busy ? '翻译中' : '翻译'}</button>
      <button onClick={save}><Bookmark size={14}/>收藏</button>
      <button onClick={() => setSel(null)}>×</button>
      <div className="translation"><b>{sel.text}</b><textarea value={meaning} onChange={e => setMeaning(e.target.value)} placeholder="翻译或手动写释义"/><small>{note}</small></div>
    </div>}
  </div>
}

function statusText(s) { return { queued: '排队中', running: 'agent 处理中', completed: '已导入', failed: '失败', unread: '未读', reading: '在读', finished: '读完', archived: '归档' }[s] || s }
function host(url) { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'article' } }

createRoot(document.getElementById('root')).render(<App />)

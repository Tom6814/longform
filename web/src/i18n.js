import React, { createContext, useContext } from 'react'

export const copy = {
  zh: {
    navLibrary: '书库', navProgress: '进度', navWords: 'Words', navSettings: '设置', mainNavigation: '主导航',
    toLightMode: '切换到浅色模式', toDarkMode: '切换到暗色模式',
    libraryTitle: '书库', libraryEmptyMeta: '等待 agent 通过 MCP 放入文章', libraryCount: '{count} 篇 · {words} words', searchPlaceholder: '搜索文章', searchLabel: '搜索文章', noSearchResults: '没有匹配的文章。',
    emptyLibraryTitle: '书库还是空的', emptyLibraryBody: '让你的 agent 连接 Longform 的 MCP endpoint，主动把文章整理后放进来。这里不需要手动粘贴链接。',
    progressTitle: '进度', progressLoading: '正在读取', progressSummary: '{minutes} 分钟 · {words} words 已读',
    metricArticles: '文章', metricReading: '在读', metricFinished: '读完', metricWords: 'Words',
    continueReading: '继续读', noActiveArticles: '没有进行中的文章。', recentlyFinished: '最近读完',
    wordsEmptyMeta: '阅读时收藏单词、短语和句子', wordsCount: '{count} 条，保留原来的语境',
    emptyWordsTitle: 'Words Book 还是空的', emptyWordsBody: '在阅读页选中任意英文片段，翻译或写下自己的理解后收藏。',
    noMeaning: '还没有释义', manualAdd: '手动添加', originalContext: '原文语境', addWordPlaceholder: '输入单词、短语或句子', lookupWord: '翻译', keyPersisted: '已保存，更新后仍会保留',
    settingsTitle: '设置', settingsSubtitle: '外观、翻译和 MCP 接入', appearance: '外观', darkMode: '暗色模式', light: '浅色', dark: '暗色',
    darkColor: '暗色颜色', slate: '灰蓝', night: '夜蓝', interfaceLanguage: '界面语言', readerChromeMode: '阅读器工具栏', chromeClick: '点击', chromeMove: '指针', articleToc: '文章目录', tableOfContents: '目录', tocSide: '目录位置', leftSide: '左侧', rightSide: '右侧',
    translationAI: '阅读翻译 AI', translationAIDesc: '只用于划词翻译，不参与文章导入。', configuredKey: '已配置，输入可替换', save: '保存', saved: '已保存',
    mcpAccess: 'MCP 接入', mcpAccessDesc: '外部 agent 使用这个 endpoint 主动导入文章。', mcpConfig: '查看配置',
    readerLoading: '正在打开文章…', confirmDelete: '删除这篇文章？', backToLibrary: '返回书库', readingSettings: '阅读设置', markFinished: '标记读完',
    theme: '主题', follow: '跟随', paper: '纸面', ink: '墨色', fontSize: '字号', width: '宽度', leading: '行距', progressDisplay: '进度显示', showReadingProgress: '显示阅读进度',
    dangerZone: '危险操作', deleteWarning: '删除后会从书库和阅读进度中移除。', deleteArticle: '删除文章',
    translating: '自动翻译中…', editableMeaning: '可编辑释义', addWords: '加入 Words Book', close: '关闭', translatingPlaceholder: '正在翻译…', meaningPlaceholder: '写下或修改释义', addedWords: '已加入 Words Book', saveShort: '收藏', manualTranslation: '未配置 AI，可手动写释义', interactiveDemo: '互动演示', timeline: '时间线', chart: '图表', audioClip: '音频片段'
  },
  en: {
    navLibrary: 'Library', navProgress: 'Progress', navWords: 'Words', navSettings: 'Settings', mainNavigation: 'Main navigation',
    toLightMode: 'Switch to light mode', toDarkMode: 'Switch to dark mode',
    libraryTitle: 'Library', libraryEmptyMeta: 'Waiting for agents to add articles through MCP', libraryCount: '{count} articles · {words} words', searchPlaceholder: 'Search articles', searchLabel: 'Search articles', noSearchResults: 'No matching articles.',
    emptyLibraryTitle: 'Your library is empty', emptyLibraryBody: 'Connect your agent to Longform’s MCP endpoint and let it place finished articles here. No manual link pasting needed.',
    progressTitle: 'Progress', progressLoading: 'Loading', progressSummary: '{minutes} min · {words} words read',
    metricArticles: 'Articles', metricReading: 'Reading', metricFinished: 'Finished', metricWords: 'Words',
    continueReading: 'Continue reading', noActiveArticles: 'No articles in progress.', recentlyFinished: 'Recently finished',
    wordsEmptyMeta: 'Save words, phrases, and sentences while reading', wordsCount: '{count} entries with their original context',
    emptyWordsTitle: 'Words Book is empty', emptyWordsBody: 'Select any English passage while reading, then keep the translation or your own note here.',
    noMeaning: 'No meaning yet', manualAdd: 'Added manually', originalContext: 'Original context', addWordPlaceholder: 'Add a word, phrase, or sentence', lookupWord: 'Translate', keyPersisted: 'Saved; kept through updates',
    settingsTitle: 'Settings', settingsSubtitle: 'Appearance, translation, and MCP access', appearance: 'Appearance', darkMode: 'Dark mode', light: 'Light', dark: 'Dark',
    darkColor: 'Dark color', slate: 'Slate blue', night: 'Night blue', interfaceLanguage: 'Interface language', readerChromeMode: 'Reader toolbar', chromeClick: 'Click', chromeMove: 'Pointer', articleToc: 'Article contents', tableOfContents: 'Contents', tocSide: 'Contents side', leftSide: 'Left', rightSide: 'Right',
    translationAI: 'Reading translation AI', translationAIDesc: 'Only used for selection translation, never for article import.', configuredKey: 'Configured; enter to replace', save: 'Save', saved: 'Saved',
    mcpAccess: 'MCP access', mcpAccessDesc: 'External agents use this endpoint to add articles.', mcpConfig: 'View config',
    readerLoading: 'Opening article…', confirmDelete: 'Delete this article?', backToLibrary: 'Back to library', readingSettings: 'Reading settings', markFinished: 'Mark finished',
    theme: 'Theme', follow: 'Auto', paper: 'Paper', ink: 'Ink', fontSize: 'Size', width: 'Width', leading: 'Leading', progressDisplay: 'Progress display', showReadingProgress: 'Show reading progress',
    dangerZone: 'Danger zone', deleteWarning: 'Deleting removes the article and its reading progress.', deleteArticle: 'Delete article',
    translating: 'Translating…', editableMeaning: 'Editable meaning', addWords: 'Add to Words Book', close: 'Close', translatingPlaceholder: 'Translating…', meaningPlaceholder: 'Write or edit the meaning', addedWords: 'Added to Words Book', saveShort: 'Save', manualTranslation: 'AI is not configured; write the meaning manually', interactiveDemo: 'Interactive demo', timeline: 'Timeline', chart: 'Chart', audioClip: 'Audio clip'
  }
}

export const I18nContext = createContext({ language: 'en', locale: 'en-US', t: key => key })

export function useI18n() {
  return useContext(I18nContext)
}

export function makeT(language) {
  return (key, vars = {}) => {
    let text = copy[language]?.[key] || copy.en[key] || key
    for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value))
    return text
  }
}

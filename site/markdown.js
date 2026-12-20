/**
 * DonMatteo Eco System — VPN Blacklist v7.0.0
 * Safe XSS-hardened Markdown Renderer & Interactive Editor Component
 */
(function initDmMarkdown() {
  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(raw) {
    const u = String(raw || '').trim();
    if (/^(https?:\/\/|\/evidence\/|evidence\/|data:image\/(png|jpeg|webp|gif);base64,)/i.test(u)) return u;
    return '';
  }

  function renderMarkdown(rawText) {
    const src = String(rawText || '').replace(/\r\n/g, '\n');
    if (!src.trim()) return '<span class="muted">—</span>';

    const codeBlocks = [];
    let work = src.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      const safeCode = escHtml(code.replace(/\n$/, ''));
      const langLbl = lang ? `<span class="md-code-lang">${escHtml(lang)}</span>` : '';
      codeBlocks.push(`<div class="md-code-wrap"><div class="md-code-head">${langLbl}<button type="button" class="md-copy-btn" data-md-copy="${idx}">Копировать</button></div><pre class="md-pre"><code>${safeCode}</code></pre></div>`);
      return `\u0000CB${idx}\u0000`;
    });

    const inlineCodes = [];
    work = work.replace(/`([^`\n]+)`/g, (_, c) => {
      const idx = inlineCodes.length;
      inlineCodes.push(`<code class="md-inline-code">${escHtml(c)}</code>`);
      return `\u0000IC${idx}\u0000`;
    });

    work = escHtml(work);

    // Blockquotes
    work = work.replace(/(^|\n)((?:&gt;[^\n]*(?:\n|$))+)/g, (_, pre, block) => {
      const inner = block.replace(/^&gt; ?/gm, '').trim();
      return `${pre}<blockquote class="md-quote">${inner}</blockquote>\n`;
    });

    // Headings
    work = work.replace(/^### (.+)$/gm, '<h4 class="md-h4">$1</h4>');
    work = work.replace(/^## (.+)$/gm, '<h3 class="md-h3">$1</h3>');
    work = work.replace(/^# (.+)$/gm, '<h2 class="md-h2">$1</h2>');

    // Spoilers ||text||
    work = work.replace(/\|\|([^\n|]+)\|\|/g, '<span class="md-spoiler" tabindex="0" title="Нажмите, чтобы раскрыть">$1</span>');

    // Bold, Italic, Strikethrough
    work = work.replace(/\*\*([^\n*]+)\*\*/g, '<strong>$1</strong>');
    work = work.replace(/~~([^\n~]+)~~/g, '<del>$1</del>');
    work = work.replace(/(^|[\s(])\*([^\n*]+)\*(?=[\s).,!?]|$)/g, '$1<em>$2</em>');

    // Markdown images ![alt](url)
    work = work.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, urlRaw) => {
      const u = safeUrl(urlRaw.replace(/&amp;/g, '&'));
      if (!u) return escHtml(alt || '');
      return `<img class="md-img" src="${escHtml(u)}" alt="${escHtml(alt)}" loading="lazy" data-md-lightbox="1" />`;
    });

    // Markdown links [text](url)
    work = work.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, urlRaw) => {
      const u = safeUrl(urlRaw.replace(/&amp;/g, '&'));
      if (!u) return label;
      return `<a class="link" href="${escHtml(u)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });

    // Bare URLs (not inside href/src)
    work = work.replace(/(^|[\s(>])(https?:\/\/[^\s<"')]+)/g, (_, pre, urlStr) => {
      const clean = urlStr.replace(/[.,;:!?]+$/, '');
      const trail = urlStr.slice(clean.length);
      return `${pre}<a class="link" href="${clean}" target="_blank" rel="noopener noreferrer">${clean}</a>${trail}`;
    });

    // Clickable @mentions -> #/profile/:login
    work = work.replace(/(^|[\s(>])@([A-Za-z0-9][A-Za-z0-9_:-]{1,38})/g, '$1<a class="md-mention" href="#/profile/$2">@$2</a>');

    // Clickable Telegram IDs (8-12 digits standalone) -> #/case/:id
    work = work.replace(/(^|[\s(,:])(\b\d{7,13}\b)(?=[\s).,!?;:]|$)/g, '$1<a class="md-tgid" href="#/case/$2" title="Проверить ID $2">$2</a>');

    // Paragraphs / line breaks
    work = work.replace(/\n{2,}/g, '</p><p class="md-p">').replace(/\n/g, '<br />');
    work = `<p class="md-p">${work}</p>`.replace(/<p class="md-p">\s*(<(?:h[234]|blockquote|div))/g, '$1').replace(/(<\/(?:h[234]|blockquote|div)>)\s*<\/p>/g, '$1');

    // Restore inline codes & code blocks
    work = work.replace(/\u0000IC(\d+)\u0000/g, (_, idx) => inlineCodes[Number(idx)] || '');
    work = work.replace(/\u0000CB(\d+)\u0000/g, (_, idx) => codeBlocks[Number(idx)] || '');

    return `<div class="md-body">${work}</div>`;
  }

  function bindMarkdownInteractive(containerEl, onOpenLightbox) {
    if (!containerEl) return;
    containerEl.querySelectorAll('.md-spoiler').forEach((sp) => {
      if (sp.dataset.bound) return;
      sp.dataset.bound = '1';
      sp.addEventListener('click', () => sp.classList.toggle('revealed'));
      sp.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sp.classList.toggle('revealed'); } });
    });
    containerEl.querySelectorAll('.md-img[data-md-lightbox]').forEach((img) => {
      if (img.dataset.bound) return;
      img.dataset.bound = '1';
      img.addEventListener('click', () => {
        if (typeof onOpenLightbox === 'function') onOpenLightbox(img.src, img.alt || 'Изображение');
      });
    });
    containerEl.querySelectorAll('.md-copy-btn').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', async () => {
        const pre = btn.closest('.md-code-wrap')?.querySelector('code');
        if (!pre) return;
        try { await navigator.clipboard.writeText(pre.textContent || ''); btn.textContent = 'Скопировано'; setTimeout(() => { btn.textContent = 'Копировать'; }, 1500); } catch {}
      });
    });
  }

  function wrapSelection(ta, before, after, placeholder = 'текст') {
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    const sel = ta.value.slice(start, end) || placeholder;
    ta.value = ta.value.slice(0, start) + before + sel + after + ta.value.slice(end);
    ta.focus();
    ta.setSelectionRange(start + before.length, start + before.length + sel.length);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function mountMarkdownEditor(containerEl, opts = {}) {
    if (!containerEl) return null;
    const maxLen = Math.max(100, Number(opts.maxLength) || 15000);
    const placeholder = opts.placeholder || 'Напишите сообщение (поддерживается Markdown, Ctrl+V для скриншотов, @упоминания)...';
    const rows = Number(opts.rows) || 5;
    const editorId = opts.id || `mde_${Math.random().toString(36).slice(2, 8)}`;

    containerEl.innerHTML = `
      <div class="mde-shell">
        <div class="mde-toolbar">
          <div class="mde-tools">
            <button type="button" class="mde-btn" data-mde="bold" title="Жирный"><b>B</b></button>
            <button type="button" class="mde-btn" data-mde="italic" title="Курсив"><i>I</i></button>
            <button type="button" class="mde-btn" data-mde="strike" title="Зачёркнутый"><s>S</s></button>
            <button type="button" class="mde-btn" data-mde="code" title="Код">&lt;/&gt;</button>
            <button type="button" class="mde-btn" data-mde="quote" title="Цитата">❝</button>
            <button type="button" class="mde-btn" data-mde="spoiler" title="Спойлер">||</button>
            <button type="button" class="mde-btn" data-mde="link" title="Ссылка">🔗</button>
            ${opts.onUploadFile ? `<button type="button" class="mde-btn" data-mde="upload" title="Прикрепить скриншот">📷</button><input type="file" accept="image/*" multiple class="hidden" data-mde-file="1" />` : ''}
          </div>
          <div class="mde-tabs">
            <button type="button" class="mde-tab active" data-mde-mode="write">Редактор</button>
            <button type="button" class="mde-tab" data-mde-mode="preview">Предпросмотр</button>
          </div>
        </div>
        <textarea id="${editorId}" class="mde-textarea" rows="${rows}" maxlength="${maxLen}" placeholder="${escHtml(placeholder)}">${escHtml(opts.initialValue || '')}</textarea>
        <div class="mde-preview hidden"></div>
        <div class="mde-foot">
          <span class="mde-hint">Markdown · <code>@логин</code> · <code>||спойлер||</code> · Ctrl+V фото</span>
          <span class="mde-count">0 / ${maxLen}</span>
        </div>
      </div>
    `;

    const ta = containerEl.querySelector('.mde-textarea');
    const prev = containerEl.querySelector('.mde-preview');
    const countEl = containerEl.querySelector('.mde-count');
    const fileInput = containerEl.querySelector('[data-mde-file]');

    const updateCount = () => { countEl.textContent = `${ta.value.length} / ${maxLen}`; };
    updateCount();

    ta.addEventListener('input', () => {
      updateCount();
      if (typeof opts.onInput === 'function') opts.onInput(ta.value);
    });

    containerEl.querySelectorAll('[data-mde]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cmd = btn.getAttribute('data-mde');
        if (cmd === 'bold') wrapSelection(ta, '**', '**', 'жирный текст');
        else if (cmd === 'italic') wrapSelection(ta, '*', '*', 'курсив');
        else if (cmd === 'strike') wrapSelection(ta, '~~', '~~', 'зачёркнутый');
        else if (cmd === 'code') wrapSelection(ta, '\n```\n', '\n```\n', 'код');
        else if (cmd === 'quote') wrapSelection(ta, '\n> ', '\n', 'цитата');
        else if (cmd === 'spoiler') wrapSelection(ta, '||', '||', 'скрытый текст');
        else if (cmd === 'link') wrapSelection(ta, '[', '](https://example.com)', 'текст ссылки');
        else if (cmd === 'upload' && fileInput) fileInput.click();
      });
    });

    containerEl.querySelectorAll('[data-mde-mode]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const mode = tab.getAttribute('data-mde-mode');
        containerEl.querySelectorAll('[data-mde-mode]').forEach((b) => b.classList.toggle('active', b === tab));
        if (mode === 'preview') {
          prev.innerHTML = renderMarkdown(ta.value);
          bindMarkdownInteractive(prev, opts.onOpenLightbox);
          ta.classList.add('hidden');
          prev.classList.remove('hidden');
        } else {
          prev.classList.add('hidden');
          ta.classList.remove('hidden');
          ta.focus();
        }
      });
    });

    const handleFiles = async (files) => {
      if (!opts.onUploadFile || !files || !files.length) return;
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue;
        try {
          const uploaded = await opts.onUploadFile(file);
          if (uploaded?.url) {
            const mdImg = `\n![${uploaded.name || file.name}](${uploaded.url})\n`;
            wrapSelection(ta, mdImg, '', '');
          }
        } catch (err) {
          if (typeof opts.onError === 'function') opts.onError(err.message || 'Ошибка загрузки');
        }
      }
    };

    if (fileInput) {
      fileInput.addEventListener('change', async () => {
        await handleFiles(fileInput.files);
        fileInput.value = '';
      });
    }

    ta.addEventListener('paste', async (e) => {
      const files = Array.from(e.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
      if (files.length && opts.onUploadFile) {
        e.preventDefault();
        await handleFiles(files);
      }
    });

    ta.addEventListener('dragover', (e) => { e.preventDefault(); containerEl.querySelector('.mde-shell')?.classList.add('dragover'); });
    ta.addEventListener('dragleave', () => containerEl.querySelector('.mde-shell')?.classList.remove('dragover'));
    ta.addEventListener('drop', async (e) => {
      e.preventDefault();
      containerEl.querySelector('.mde-shell')?.classList.remove('dragover');
      if (e.dataTransfer?.files?.length) await handleFiles(e.dataTransfer.files);
    });

    return {
      textarea: ta,
      getValue: () => ta.value,
      setValue: (v) => { ta.value = String(v || ''); updateCount(); },
      clear: () => { ta.value = ''; updateCount(); },
      focus: () => ta.focus(),
    };
  }

  window.DM_MD = {
    escapeHtml: escHtml,
    render: renderMarkdown,
    bindInteractive: bindMarkdownInteractive,
    mountEditor: mountMarkdownEditor,
  };
})();

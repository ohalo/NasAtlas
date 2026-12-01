/* =========================================================
   ToolHarbor · 工具港 — application logic
   ========================================================= */

(function () {
  'use strict';

  var ACCENTS = {
    teal: '#0d9488', blue: '#2563eb', cyan: '#0891b2', indigo: '#6366f1',
    amber: '#d97706', emerald: '#059669', rose: '#e11d48', violet: '#7c3aed'
  };

  var state = {
    catalog: null,
    query: '',
    tags: new Set(),
    sort: 'default',
    theme: null
  };

  var $ = function (selector, root) { return (root || document).querySelector(selector); };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function debounce(fn, wait) {
    var timer;
    return function () {
      var args = arguments, self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  }

  function formatStars(num) {
    if (num == null || isNaN(num)) return null;
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'm';
    if (num >= 1000) return (num / 1000).toFixed(num >= 10000 ? 0 : 1) + 'k';
    return String(num);
  }

  function formatDate(value) {
    if (!value) return null;
    var date = new Date(value);
    if (isNaN(date.getTime())) return String(value).slice(0, 10);
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, '0');
    var d = String(date.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function icon(name) {
    return '<svg class="icon"><use href="#i-' + name + '"/></svg>';
  }

  function toast(message) {
    var el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        var ok = document.execCommand('copy');
        document.body.removeChild(area);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (err) {
        document.body.removeChild(area);
        reject(err);
      }
    });
  }

  /* ---------- theme ---------- */

  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem('toolharbor-theme'); } catch (e) {}
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    setTheme(saved || (prefersDark ? 'dark' : 'light'), false);

    $('#themeToggle').addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      setTheme(next, true);
    });
  }

  function setTheme(theme, persist) {
    document.documentElement.setAttribute('data-theme', theme);
    state.theme = theme;
    if (persist) {
      try { localStorage.setItem('toolharbor-theme', theme); } catch (e) {}
    }
    var meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0b1220' : '#0d9488');
  }

  /* ---------- data + render ---------- */

  function loadCatalog() {
    return fetch('data/catalog.json', { cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .catch(function () {
        $('#catalog').innerHTML =
          '<div class="empty-state"><div class="empty-icon">⚓</div><h3>数据加载失败</h3>' +
          '<p>直接双击打开 HTML 时浏览器会限制本地数据读取。<br>请在项目目录运行 <code>python3 -m http.server 8000</code>，然后访问 http://localhost:8000</p></div>';
        throw new Error('catalog load failed');
      });
  }

  function renderSectionNav(sections) {
    $('#sectionNavInner').innerHTML = sections.map(function (section) {
      var count = section.groups.reduce(function (sum, group) { return sum + group.items.length; }, 0);
      return '<a href="#section-' + escapeHtml(section.id) + '" data-nav="' + escapeHtml(section.id) + '">' +
        '<span class="nav-emoji">' + escapeHtml(section.icon || '·') + '</span>' +
        escapeHtml(section.name) + '<span class="nav-count">' + count + '</span></a>';
    }).join('');
  }

  function renderCard(item, section, group) {
    var accent = ACCENTS[section.accent] || ACCENTS.teal;
    var links = '';

    if (item.website) {
      links += '<a class="card-link" href="' + escapeHtml(item.website) + '" target="_blank" rel="noopener noreferrer" title="访问官网" aria-label="访问 ' + escapeHtml(item.name) + ' 官网">' + icon('external') + '</a>';
    }
    if (item.github) {
      links += '<a class="card-link" href="https://github.com/' + escapeHtml(item.github) + '" target="_blank" rel="noopener noreferrer" title="GitHub 仓库" aria-label="查看 ' + escapeHtml(item.name) + ' 的 GitHub 仓库">' + icon('github') + '</a>';
    }
    if (item.docs) {
      links += '<a class="card-link" href="' + escapeHtml(item.docs) + '" target="_blank" rel="noopener noreferrer" title="使用文档" aria-label="查看 ' + escapeHtml(item.name) + ' 文档">' + icon('book') + '</a>';
    }

    var tags = (item.tags || []).slice(0, 4).map(function (tag) {
      var cls = tag === 'Docker部署' ? ' card-tag-docker' : '';
      return '<button class="card-tag' + cls + '" data-tag-filter="' + escapeHtml(tag) + '" type="button">' + escapeHtml(tag) + '</button>';
    }).join('');

    var meta = '';
    if (item.license) meta += '<span class="license-badge" title="开源协议">' + escapeHtml(item.license) + '</span>';
    if (item.stars != null) meta += '<span class="meta-item" title="GitHub Star">' + icon('star') + formatStars(item.stars) + '</span>';
    if (item.pushedAt) meta += '<span class="meta-item" title="最近更新">' + icon('clock') + escapeHtml(formatDate(item.pushedAt)) + '</span>';

    var dockerBtn = item.docker
      ? '<button class="docker-btn" type="button" data-docker="' + escapeHtml(item.docker) + '" title="复制 Docker 部署命令">' + icon('terminal') + 'Docker 命令</button>'
      : '';

    var searchText = [item.name, item.desc, item.license || '', (item.tags || []).join(' '),
      group.name, section.name, item.github || ''].join(' ').toLowerCase();

    return '<article class="tool-card" style="--accent:' + accent + '"' +
      ' data-id="' + escapeHtml(item.id) + '" data-search="' + escapeHtml(searchText) + '"' +
      ' data-desc="' + escapeHtml(item.desc) + '" data-tags="' + escapeHtml((item.tags || []).join('|')) + '"' +
      ' data-stars="' + (item.stars == null ? '' : escapeHtml(item.stars)) + '"' +
      ' data-pushedat="' + escapeHtml(item.pushedAt || '') + '">' +
      '<div class="card-top"><div class="card-title-wrap"><h4>' + escapeHtml(item.name) + '</h4>' +
      (item.featured ? '<span class="badge-featured">精选</span>' : '') +
      '</div><div class="card-links">' + links + '</div></div>' +
      '<p class="card-desc">' + escapeHtml(item.desc) + '</p>' +
      '<div class="card-tags">' + tags + '</div>' +
      '<div class="card-footer">' + meta + dockerBtn + '</div>' +
      '</article>';
  }

  function renderCatalog(catalog) {
    var html = catalog.sections.map(function (section) {
      var total = section.groups.reduce(function (sum, group) { return sum + group.items.length; }, 0);
      var accent = ACCENTS[section.accent] || ACCENTS.teal;
      var groups = section.groups.map(function (group) {
        return '<div class="group-block" data-group="' + escapeHtml(group.id) + '">' +
          '<h3 class="group-title"><span class="group-bar"></span>' + escapeHtml(group.name) +
          '<small>' + group.items.length + ' 项</small></h3>' +
          '<div class="card-grid">' + group.items.map(function (item) {
            return renderCard(item, section, group);
          }).join('') + '</div></div>';
      }).join('');

      return '<section class="catalog-section" id="section-' + escapeHtml(section.id) + '" data-section="' + escapeHtml(section.id) + '" style="--accent:' + accent + '">' +
        '<div class="section-title-row"><div class="section-title-icon">' + escapeHtml(section.icon || '·') + '</div>' +
        '<div><h2>' + escapeHtml(section.name) + '</h2><p>' + escapeHtml(section.description || '') + '</p></div>' +
        '<span class="section-count">' + total + ' 个工具</span></div>' + groups + '</section>';
    }).join('');

    $('#catalog').innerHTML = html;

    var meta = catalog.meta || {};
    $('#statTools').textContent = meta.total || $$('.tool-card').length;
    $('#statSections').textContent = meta.sectionCount || catalog.sections.length;
    $('#statUpdated').textContent = formatDate(meta.updatedAt) || '—';
    $('#sideUpdated').textContent = formatDate(meta.updatedAt) || '—';
  }

  function renderLearningLinks(catalog) {
    var section = catalog.sections.find(function (item) { return item.id === 'learning'; });
    if (!section) return;
    var items = [];
    section.groups.forEach(function (group) {
      group.items.forEach(function (item) { items.push(item); });
    });
    $('#learningLinks').innerHTML = items.slice(0, 12).map(function (item) {
      return '<a class="learning-link" href="' + escapeHtml(item.website || '#') + '" target="_blank" rel="noopener noreferrer">' +
        icon('book') + '<span><strong>' + escapeHtml(item.name) + '</strong><span>' + escapeHtml(item.desc.slice(0, 34)) + '…</span></span></a>';
    }).join('');
  }

  /* ---------- filtering ---------- */

  function terms() {
    return state.query.toLowerCase().split(/\s+/).filter(Boolean);
  }

  function applyFilters() {
    var words = terms();
    var selected = Array.from(state.tags);
    var visible = 0;

    $$('.tool-card').forEach(function (card) {
      var hay = card.getAttribute('data-search') || '';
      var cardTags = (card.getAttribute('data-tags') || '').split('|');
      var matchQuery = words.every(function (word) { return hay.indexOf(word) !== -1; });
      var matchTags = selected.every(function (tag) { return cardTags.indexOf(tag) !== -1; });
      var show = matchQuery && matchTags;
      card.classList.toggle('card-hidden', !show);
      if (show) visible++;

      var descEl = $('.card-desc', card);
      var original = card.getAttribute('data-desc') || '';
      if (show && words.length) {
        var highlighted = escapeHtml(original);
        words.forEach(function (word) {
          highlighted = highlighted.replace(new RegExp('(' + escapeRegExp(word) + ')', 'gi'), '<mark class="hit">$1</mark>');
        });
        descEl.innerHTML = highlighted;
      } else {
        descEl.textContent = original;
      }
    });

    $$('.group-block').forEach(function (group) {
      var any = $$('.tool-card', group).some(function (card) { return !card.classList.contains('card-hidden'); });
      group.classList.toggle('card-hidden', !any);
    });

    $$('.catalog-section').forEach(function (section) {
      var any = $$('.tool-card', section).some(function (card) { return !card.classList.contains('card-hidden'); });
      section.classList.toggle('card-hidden', !any);
    });

    var total = $$('.tool-card').length;
    var filtered = words.length || selected.length;
    $('#resultInfo').innerHTML = filtered
      ? '找到 <strong>' + visible + '</strong> / ' + total + ' 个工具'
      : '全部工具 <strong>' + total + '</strong> 个';
    $('#emptyState').hidden = visible > 0;
    $('#catalog').hidden = visible === 0;

    applySort();
    renderActiveTags();
  }

  function applySort() {
    $$('.group-block').forEach(function (group) {
      var grid = $('.card-grid', group);
      if (!grid) return;
      var cards = $$('.tool-card', grid);
      cards.sort(function (a, b) {
        if (state.sort === 'stars') {
          return (Number(b.getAttribute('data-stars')) || 0) - (Number(a.getAttribute('data-stars')) || 0);
        }
        if (state.sort === 'updated') {
          return String(b.getAttribute('data-pushedat') || '').localeCompare(String(a.getAttribute('data-pushedat') || ''));
        }
        if (state.sort === 'name') {
          return $('h4', a).textContent.localeCompare($('h4', b).textContent, 'zh-CN');
        }
        return 0;
      });
      cards.forEach(function (card) { grid.appendChild(card); });
    });
  }

  function renderActiveTags() {
    var container = $('#activeTags');
    var tags = Array.from(state.tags);
    container.hidden = tags.length === 0;
    container.innerHTML = tags.map(function (tag) {
      return '<span class="active-tag">#' + escapeHtml(tag) +
        '<button type="button" data-remove-tag="' + escapeHtml(tag) + '" aria-label="移除标签 ' + escapeHtml(tag) + '">×</button></span>';
    }).join('');
    $$('.quick-tag').forEach(function (button) {
      button.classList.toggle('active', state.tags.has(button.getAttribute('data-tag')));
    });
  }

  function toggleTag(tag) {
    if (!tag) return;
    state.tags.has(tag) ? state.tags.delete(tag) : state.tags.add(tag);
    applyFilters();
  }

  function resetFilters() {
    state.query = '';
    state.tags.clear();
    $('#searchInput').value = '';
    $('#searchClear').hidden = true;
    applyFilters();
  }

  /* ---------- events ---------- */

  function initEvents() {
    var searchInput = $('#searchInput');
    searchInput.addEventListener('input', debounce(function () {
      state.query = searchInput.value.trim();
      $('#searchClear').hidden = !searchInput.value;
      applyFilters();
    }, 120));

    $('#searchClear').addEventListener('click', function () {
      searchInput.value = '';
      state.query = '';
      this.hidden = true;
      applyFilters();
      searchInput.focus();
    });

    $('#quickTags').addEventListener('click', function (event) {
      var button = event.target.closest('[data-tag]');
      if (button) toggleTag(button.getAttribute('data-tag'));
    });

    $('#activeTags').addEventListener('click', function (event) {
      var button = event.target.closest('[data-remove-tag]');
      if (button) toggleTag(button.getAttribute('data-remove-tag'));
    });

    $('#catalog').addEventListener('click', function (event) {
      var docker = event.target.closest('[data-docker]');
      if (docker) {
        copyText(docker.getAttribute('data-docker')).then(function () {
          var original = docker.innerHTML;
          docker.classList.add('copied');
          docker.innerHTML = icon('check') + '已复制';
          toast('Docker 命令已复制到剪贴板');
          setTimeout(function () {
            docker.classList.remove('copied');
            docker.innerHTML = original;
          }, 2000);
        }).catch(function () { toast('复制失败，请手动选中命令'); });
        return;
      }
      var tag = event.target.closest('[data-tag-filter]');
      if (tag) toggleTag(tag.getAttribute('data-tag-filter'));
    });

    $('#sortSelect').addEventListener('change', function () {
      state.sort = this.value;
      applySort();
    });

    $('#resetFilters').addEventListener('click', resetFilters);

    document.addEventListener('keydown', function (event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
      if (event.key === 'Escape' && document.activeElement === searchInput && searchInput.value) {
        searchInput.value = '';
        state.query = '';
        $('#searchClear').hidden = true;
        applyFilters();
      }
    });

    $('#menuToggle').addEventListener('click', function () {
      var nav = $('#topnav');
      var open = nav.classList.toggle('open');
      this.setAttribute('aria-expanded', String(open));
      this.innerHTML = icon(open ? 'close' : 'menu');
    });

    $('#topnav').addEventListener('click', function (event) {
      if (event.target.closest('a')) {
        this.classList.remove('open');
        $('#menuToggle').setAttribute('aria-expanded', 'false');
      }
    });

    $('#backToTop').addEventListener('click', function (event) {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    initScrollSpy();
    initSubmitModal();
    initToolbox();
  }

  function initScrollSpy() {
    var links = $$('#sectionNavInner a');
    if (!links.length || !('IntersectionObserver' in window)) return;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        links.forEach(function (link) {
          link.classList.toggle('active', link.getAttribute('data-nav') === entry.target.getAttribute('data-section'));
        });
      });
    }, { rootMargin: '-140px 0px -60% 0px', threshold: 0 });
    $$('.catalog-section').forEach(function (section) { observer.observe(section); });
  }

  function initSubmitModal() {
    var modal = $('#submitModal');
    function open() { modal.hidden = false; document.body.style.overflow = 'hidden'; }
    function close() { modal.hidden = true; document.body.style.overflow = ''; }
    $('#submitBtn').addEventListener('click', open);
    $$('[data-close-modal]').forEach(function (el) { el.addEventListener('click', close); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !modal.hidden) close();
    });

    $('#submitForm').addEventListener('submit', function (event) {
      event.preventDefault();
      var data = new FormData(this);
      var body = [
        '**工具名称**：' + data.get('name'),
        '**项目网址**：' + data.get('url'),
        '**GitHub**：' + (data.get('github') || '未提供'),
        '**推荐分类**：' + (data.get('category') || '请站长判断'),
        '',
        '**简介**：',
        data.get('desc'),
        '',
        '---',
        '请站长审核后收录，谢谢！'
      ].join('\n');
      var url = 'https://github.com/ohalo/NasAtlas/issues/new?title=' +
        encodeURIComponent('提交工具：' + data.get('name')) + '&body=' + encodeURIComponent(body);
      window.open(url, '_blank', 'noopener');
      close();
      toast('已打开 GitHub 提交页面');
    });
  }

  /* ---------- toolbox ---------- */

  function initToolbox() {
    $$('.toolbox-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        var name = tab.getAttribute('data-tool');
        $$('.toolbox-tab').forEach(function (item) {
          var active = item === tab;
          item.classList.toggle('active', active);
          item.setAttribute('aria-selected', String(active));
        });
        $$('.tool-panel').forEach(function (panel) {
          var active = panel.id === 'panel-' + name;
          panel.classList.toggle('active', active);
          panel.hidden = !active;
        });
        if (name === 'qrcode') generateQR();
      });
    });

    initJsonTool();
    initTimestampTool();
    initIpTool();
    initRegexTool();
    initBase64Tool();
    initQrTool();
  }

  function setStatus(el, message, type) {
    el.textContent = message;
    el.className = 'panel-status' + (type ? ' ' + type : '');
  }

  function initJsonTool() {
    var input = $('#jsonInput');
    var status = $('#jsonStatus');
    var actions = {
      'json-format': function (obj) { return JSON.stringify(obj, null, 2); },
      'json-minify': function (obj) { return JSON.stringify(obj); },
      'json-escape': function (obj) { return JSON.stringify(JSON.stringify(obj)); }
    };

    $$('[data-action]').forEach(function (button) {
      button.addEventListener('click', function () {
        var action = actions[button.getAttribute('data-action')];
        if (!action) return;
        var raw = input.value.trim();
        if (!raw) { setStatus(status, '请先粘贴 JSON 文本', 'error'); return; }
        try {
          input.value = action(JSON.parse(raw));
          setStatus(status, '处理完成', 'success');
        } catch (error) {
          setStatus(status, 'JSON 解析失败：' + error.message, 'error');
        }
      });
    });
  }

  function initTimestampTool() {
    var nowEl = $('#tsNow');
    var input = $('#tsInput');
    var result = $('#tsResult');
    var dateInput = $('#dateInput');
    var dateResult = $('#dateResult');

    function tick() {
      var d = new Date();
      nowEl.textContent = d.toLocaleString('zh-CN', { hour12: false }) + '  (UTC+8)';
    }
    tick();
    setInterval(tick, 1000);

    function convert() {
      var raw = input.value.trim();
      if (!raw) { result.textContent = '等待输入…'; return; }
      var value = Number(raw);
      if (!isFinite(value)) { result.innerHTML = '<span style="color:#dc2626">请输入有效数字</span>'; return; }
      var unit = $('input[name="tsUnit"]:checked').value;
      if (unit === 'auto') unit = Math.abs(value) >= 1e11 ? 'ms' : 's';
      var ms = unit === 'ms' ? value : value * 1000;
      var d = new Date(ms);
      if (isNaN(d.getTime())) { result.innerHTML = '<span style="color:#dc2626">时间戳超出有效范围</span>'; return; }
      var local = d.toLocaleString('zh-CN', { hour12: false });
      var utc = d.toISOString().replace('T', ' ').slice(0, 19);
      var diff = Date.now() - ms;
      var relative = Math.abs(diff) < 60000 ? '刚刚' :
        (diff > 0 ? Math.floor(diff / 86400000) + ' 天前' : Math.floor(-diff / 86400000) + ' 天后');
      result.innerHTML =
        '<div class="row"><span>本地时间（UTC+8）</span><strong>' + local + '</strong></div>' +
        '<div class="row"><span>UTC 时间</span><strong>' + utc + '</strong></div>' +
        '<div class="row"><span>相对现在</span><strong>' + relative + '</strong></div>';
    }

    input.addEventListener('input', convert);
    $$('input[name="tsUnit"]').forEach(function (radio) { radio.addEventListener('change', convert); });

    $('#tsNowCopy').addEventListener('click', function () {
      copyText(String(Math.floor(Date.now() / 1000))).then(function () { toast('当前秒级时间戳已复制'); });
    });

    function convertDate() {
      if (!dateInput.value) { dateResult.textContent = '选择日期后显示秒级与毫秒级时间戳'; return; }
      var ms = new Date(dateInput.value).getTime();
      if (isNaN(ms)) { dateResult.textContent = '日期无效'; return; }
      dateResult.innerHTML =
        '<div class="row"><span>秒级时间戳</span><strong>' + Math.floor(ms / 1000) + '</strong></div>' +
        '<div class="row"><span>毫秒级时间戳</span><strong>' + ms + '</strong></div>';
    }
    dateInput.addEventListener('input', convertDate);
  }

  function initIpTool() {
    function analyze() {
      var raw = $('#ipInput').value.trim();
      var result = $('#ipResult');
      var parts = raw.split('.');
      if (parts.length !== 4 || parts.some(function (p) { return !/^\d{1,3}$/.test(p) || Number(p) > 255; })) {
        result.innerHTML = '<div class="kv-empty">请输入有效的 IPv4 地址，例如 192.168.1.10</div>';
        return;
      }
      var nums = parts.map(Number);
      var a = nums[0], b = nums[1];
      var type = '公网地址';
      if (a === 10) type = '私有地址（10/8）';
      else if (a === 172 && b >= 16 && b <= 31) type = '私有地址（172.16/12）';
      else if (a === 192 && b === 168) type = '私有地址（192.168/16）';
      else if (a === 127) type = '回环地址（localhost）';
      else if (a === 169 && b === 254) type = '链路本地地址（APIPA）';
      else if (a === 100 && b >= 64 && b <= 127) type = '运营商级 NAT（100.64/10）';
      else if (a >= 224 && a <= 239) type = '组播地址';
      else if (a >= 240) type = '保留地址';
      else if (a === 0) type = '当前网络';

      var binary = nums.map(function (n) { return n.toString(2).padStart(8, '0'); }).join(' . ');
      var integer = ((a * 256 + b) * 256 + nums[2]) * 256 + nums[3];
      var network = a + '.' + b + '.' + nums[2] + '.0/24';
      var cls = a < 128 ? 'A 类' : a < 192 ? 'B 类' : a < 224 ? 'C 类' : a < 240 ? 'D/E 类' : '保留';

      result.innerHTML = [
        ['地址类型', type], ['地址类别', cls], ['二进制表示', binary],
        ['整数值', integer.toLocaleString('en-US')], ['所在 /24 网段', network],
        ['本机可用主机位', a >= 224 ? '不适用' : '254 个']
      ].map(function (row) {
        return '<div class="kv-item"><span>' + row[0] + '</span><strong>' + row[1] + '</strong></div>';
      }).join('');
    }
    $('#ipAnalyze').addEventListener('click', analyze);
    $('#ipInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') analyze(); });
  }

  function initRegexTool() {
    var pattern = $('#regexPattern');
    var flags = $('#regexFlags');
    var text = $('#regexText');
    var result = $('#regexResult');

    function run() {
      var source = pattern.value;
      if (!source) { result.textContent = '等待输入…'; return; }
      var regex;
      try { regex = new RegExp(source, flags.value); }
      catch (error) { result.innerHTML = '<span style="color:#dc2626">正则语法错误：' + escapeHtml(error.message) + '</span>'; return; }

      var hits = [];
      var content = text.value;
      try {
        var match;
        while ((match = regex.exec(content)) !== null) {
          hits.push({ start: match.index, end: match.index + match[0].length, value: match[0] });
          if (!regex.global && !regex.sticky) break;
          if (match[0] === '') regex.lastIndex++;
          if (hits.length >= 200) break;
        }
      } catch (error) {
        result.innerHTML = '<span style="color:#dc2626">匹配失败：' + escapeHtml(error.message) + '</span>';
        return;
      }

      if (!hits.length) { result.textContent = '没有匹配结果'; return; }
      var html = '', cursor = 0;
      hits.forEach(function (hit) {
        html += escapeHtml(content.slice(cursor, hit.start));
        html += '<mark>' + escapeHtml(hit.value || '∅') + '</mark>';
        cursor = hit.end;
      });
      html += escapeHtml(content.slice(cursor));
      result.innerHTML = '<div class="match-count">匹配 ' + hits.length + ' 处</div><div style="white-space:pre-wrap;word-break:break-word">' + html + '</div>';
    }

    [pattern, flags, text].forEach(function (el) { el.addEventListener('input', run); });
  }

  function initBase64Tool() {
    var source = $('#b64Source');
    var target = $('#b64Target');

    function encodeUtf8(text) {
      var bytes = new TextEncoder().encode(text);
      var binary = '';
      Array.prototype.forEach.call(bytes, function (byte) { binary += String.fromCharCode(byte); });
      return btoa(binary);
    }

    function decodeUtf8(text) {
      var binary = atob(text.replace(/\s/g, ''));
      var bytes = Uint8Array.from(binary, function (char) { return char.charCodeAt(0); });
      return new TextDecoder().decode(bytes);
    }

    $('#b64Encode').addEventListener('click', function () {
      try { target.value = encodeUtf8(source.value); }
      catch (error) { toast('编码失败：' + error.message); }
    });

    $('#b64Decode').addEventListener('click', function () {
      try { target.value = decodeUtf8(source.value); }
      catch (error) { toast('解码失败：内容不是有效 Base64'); }
    });

    $('#b64Swap').addEventListener('click', function () {
      var temp = source.value;
      source.value = target.value;
      target.value = temp;
    });
  }

  function initQrTool() {
    $('#qrGenerate').addEventListener('click', generateQR);
    $('#qrLevel').addEventListener('change', generateQR);
    $('#qrSize').addEventListener('change', generateQR);
    $('#qrText').addEventListener('input', debounce(generateQR, 300));
    $('#qrDownload').addEventListener('click', function () {
      var canvas = $('#qrCanvas');
      if (!canvas.dataset.ready) { toast('请先生成二维码'); return; }
      var link = document.createElement('a');
      link.download = 'toolharbor-qrcode.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
    });
  }

  function generateQR() {
    var canvas = $('#qrCanvas');
    var text = $('#qrText').value.trim();
    var note = $('#qrNote');
    if (!text) {
      note.textContent = '请输入要编码的内容。';
      canvas.dataset.ready = '';
      return;
    }
    if (!window.QRCode || typeof window.QRCode.encode !== 'function') {
      note.textContent = '二维码模块未加载。';
      return;
    }
    try {
      var size = Number($('#qrSize').value) || 300;
      var modules = window.QRCode.encode(text, $('#qrLevel').value);
      var ctx = canvas.getContext('2d');
      var scale = Math.max(1, Math.floor(size / modules.length));
      var quiet = 4;
      var pixelSize = (modules.length + quiet * 2) * scale;
      canvas.width = pixelSize;
      canvas.height = pixelSize;
      canvas.style.width = size + 'px';
      canvas.style.height = size + 'px';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pixelSize, pixelSize);
      ctx.fillStyle = '#0f172a';
      for (var row = 0; row < modules.length; row++) {
        for (var col = 0; col < modules.length; col++) {
          if (modules[row][col]) {
            ctx.fillRect((col + quiet) * scale, (row + quiet) * scale, scale, scale);
          }
        }
      }
      canvas.dataset.ready = '1';
      note.textContent = '已生成 ' + modules.length + '×' + modules.length + ' 矩阵 · 内容仅在本地处理。';
    } catch (error) {
      note.textContent = '生成失败：' + error.message + '（内容可能过长）';
      canvas.dataset.ready = '';
    }
  }

  /* ---------- boot ---------- */

  initTheme();
  initEvents();

  loadCatalog().then(function (catalog) {
    state.catalog = catalog;
    renderSectionNav(catalog.sections);
    renderCatalog(catalog);
    renderLearningLinks(catalog);
    applyFilters();
  }).catch(function () {
    // 已在 loadCatalog 中展示错误信息
  });
})();

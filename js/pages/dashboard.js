/**
 * pages/dashboard.js —— 首页 Dashboard 页面渲染
 * 暴露 window.Pages.dashboard(container)
 * 依赖：ui.js, services/dashboard.js, services/auth.js
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Dashboard = global.Dashboard;
  var Auth = global.Auth;

  // 角色名映射（复用 app.js 里的逻辑；也兼容直接 role 字符串）
  function roleLabel(role) {
    return { boss: '老板', optometrist: '验光师', reception: '前台', clerk: '店员', inventory: '库管' }[role] || role;
  }

  // 数字格式化：金额 ¥ 千分位
  function fmtMoney(n) {
    var v = Number(n) || 0;
    if (v === 0) return '0';
    return v.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
  }
  function fmtCount(n) {
    var v = Number(n) || 0;
    return String(v);
  }

  // ========== 顶栏（页面内，不是全局 header）：门店选择、角色、日期 ==========
  function renderTopBar(snap) {
    var stores = Dashboard.getStores();
    var user = (Auth && typeof Auth.currentUser === 'function') ? Auth.currentUser() : null;
    var now = new Date();
    var dateStr = now.toLocaleDateString('zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long'
    });

    // 门店下拉
    var select = UI.el('select', {
      class: 'form-select',
      style: { minWidth: '140px', padding: '0.4rem 0.6rem' }
    }, stores.map(function (s) {
      return UI.el('option', {
        value: s.id,
        attrs: (s.id === snap.storeId) ? { selected: 'selected' } : null
      }, s.name);
    }));
    select.addEventListener('change', function () {
      var newId = select.value;
      if (Dashboard.setDefaultStore(newId)) {
        UI.toast('已切换门店', 'success');
        // 刷新同一路由 → 触发重渲染
        var cur = global.location.hash;
        global.location.hash = '#/features';
        setTimeout(function () { global.location.hash = cur || '#/dashboard'; }, 10);
      }
    });

    var roleChip = user
      ? UI.el('span', { class: 'card-subtitle', style: { marginBottom: 0, marginRight: '0.6rem' } },
          '角色：' + roleLabel(user.role) + ' · ' + (user.name || ''))
      : null;

    var dateChip = UI.el('span', { class: 'card-subtitle', style: { marginBottom: 0 } }, dateStr);

    var row = UI.el('div', {
      style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }
    }, [
      UI.el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 } }, [
        UI.el('span', { style: { fontSize: '0.85rem', color: 'var(--text-2)' } }, '门店：'),
        select
      ]),
      UI.el('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap' } }, [roleChip, dateChip])
    ]);

    return UI.el('div', { class: 'card', style: { padding: '0.75rem 1rem' } }, [row]);
  }

  // ========== 九宫格 ==========
  function renderGrid(grid) {
    var cards = grid.map(function (item) {
      var prefix = item.prefix || '';
      var isMoney = !!item.prefix;
      var mainVal = isMoney ? (prefix + fmtMoney(item.today)) : fmtCount(item.today);
      var subVal = isMoney ? (prefix + fmtMoney(item.week)) : fmtCount(item.week);
      var todayLbl = item.todayLabel || '今日';
      var weekLbl = item.weekLabel || '本周';
      var dataAttrs = {
        dataset: {
          key: item.key,
          warn: item.warn ? 'true' : 'false'
        }
      };
      if (item.warn) dataAttrs.attrs = { 'data-warn': 'true' };

      var cardCls = 'db-grid-card' + (item.warn ? ' is-warn' : '');
      // 图标背景色
      var iconBg = item.warn
        ? 'background:var(--danger);color:#fff;'
        : 'background:var(--primary-soft);color:var(--primary);';

      var cardEl = UI.el('div', Object.assign({ class: cardCls }, dataAttrs), [
        UI.el('div', {
          class: 'db-card-head',
          style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }
        }, [
          UI.el('div', { class: 'db-card-label', style: { fontSize: '0.8rem', color: 'var(--text-2)' } }, item.label),
          UI.el('div', {
            class: 'db-card-icon',
            style: [
              'width:30px;height:30px;border-radius:9px;',
              'display:inline-flex;align-items:center;justify-content:center;',
              'font-size:0.95rem;', iconBg
            ].join('')
          }, item.icon || '📊')
        ]),
        UI.el('div', {
          class: 'db-card-main',
          style: [
            'font-size:1.45rem;font-weight:700;line-height:1.2;',
            item.warn ? 'color:var(--danger);' : 'color:var(--text-1);'
          ].join('')
        }, mainVal),
        UI.el('div', {
          class: 'db-card-sub',
          style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: '0.35rem' }
        }, [
          UI.el('span', { style: { fontSize: '0.72rem', color: 'var(--text-3)' } }, todayLbl),
          UI.el('span', {
            style: {
              fontSize: '0.82rem', color: item.week ? 'var(--text-2)' : 'var(--text-3)',
              fontWeight: item.week ? '600' : '400'
            }
          }, weekLbl + ' ' + subVal)
        ])
      ]);

      return cardEl;
    });

    return UI.el('div', {
      class: 'db-grid',
      style: [
        'display:grid;',
        'grid-template-columns:repeat(3, 1fr);',
        'gap:0.7rem;',
        'margin-bottom:0.9rem;'
      ].join(''),
      attrs: { 'data-grid-root': '1' }
    }, cards);
  }

  // ========== 常用功能区（6 卡片 + 排序模式） ==========
  function renderQuickActions(quickActions) {
    var root = UI.el('div', {});
    var section = UI.el('div', { class: 'section-title' }, [
      '常用功能',
      UI.el('a', {
        class: 'link-more',
        href: 'javascript:;',
        onclick: function () { toggleSortMode(); }
      }, '管理排序 ✎')
    ]);

    var gridWrap = UI.el('div', {
      class: 'db-quick-grid',
      style: [
        'display:grid;',
        'grid-template-columns:repeat(3, 1fr);',
        'gap:0.6rem;',
        'margin-bottom:0.9rem;'
      ].join(''),
      attrs: { 'data-quick-root': '1' }
    });

    var sortMode = false;
    var sortModeHint = UI.el('div', {
      class: 'card',
      style: {
        padding: '0.7rem 1rem', marginBottom: '0.6rem',
        display: 'none', alignItems: 'center', justifyContent: 'space-between',
        background: 'var(--primary-soft)', color: 'var(--primary)'
      }
    }, [
      UI.el('div', { style: { fontSize: '0.85rem', fontWeight: '500' } }, '排序模式：点击 ▲▼ 调整顺序，完成后点「保存」'),
      UI.el('div', { style: { display: 'flex', gap: '0.4rem' } }, [
        UI.el('button', {
          class: 'btn btn-primary',
          style: { padding: '0.3rem 0.7rem', minHeight: 'auto', fontSize: '0.8rem' },
          onclick: function () { saveOrder(); }
        }, '保存'),
        UI.el('button', {
          class: 'btn btn-ghost',
          style: { padding: '0.3rem 0.7rem', minHeight: 'auto', fontSize: '0.8rem' },
          onclick: function () { toggleSortMode(false); }
        }, '取消')
      ])
    ]);

    function buildCards() {
      gridWrap.innerHTML = '';
      quickActions.forEach(function (qa, idx) {
        var card = renderQuickCard(qa, idx);
        gridWrap.appendChild(card);
      });
      refreshSortModeUI();
    }

    function renderQuickCard(qa, idx) {
      var orderBtns = UI.el('div', {
        class: 'db-quick-sort',
        style: {
          display: 'none',
          position: 'absolute',
          top: '4px', right: '4px',
          gap: '2px'
        }
      }, [
        UI.el('button', {
          class: 'btn btn-ghost',
          style: {
            padding: '0 4px', minHeight: '20px', width: '20px',
            borderRadius: '4px', fontSize: '0.7rem'
          },
          onclick: function (e) { e.preventDefault(); e.stopPropagation(); move(idx, -1); }
        }, '▲'),
        UI.el('button', {
          class: 'btn btn-ghost',
          style: {
            padding: '0 4px', minHeight: '20px', width: '20px',
            borderRadius: '4px', fontSize: '0.7rem'
          },
          onclick: function (e) { e.preventDefault(); e.stopPropagation(); move(idx, 1); }
        }, '▼')
      ]);

      var cardEl = UI.el('a', {
        class: 'db-quick-card',
        href: sortMode ? 'javascript:;' : qa.route,
        attrs: { 'data-quick-key': qa.key, 'data-quick-index': String(idx) },
        style: [
          'position:relative;',
          'display:flex;flex-direction:column;align-items:center;justify-content:center;',
          'gap:0.35rem;',
          'padding:0.85rem 0.25rem;',
          'background:var(--bg-2);',
          'border:1px solid var(--border);',
          'border-radius:12px;',
          'transition:background .12s ease, transform .1s ease;'
        ].join(''),
        onclick: function (e) {
          if (sortMode) { e.preventDefault(); return; }
          // 正常跳转，交给 hashchange
        },
        oncontextmenu: function (e) {
          e.preventDefault();
          e.stopPropagation();
          toggleSortMode(true);
        }
      }, [
        orderBtns,
        UI.el('div', {
          class: 'db-quick-icon',
          style: [
            'width:40px;height:40px;border-radius:12px;',
            'display:inline-flex;align-items:center;justify-content:center;',
            'background:var(--primary-soft);color:var(--primary);',
            'font-size:1.2rem;'
          ].join('')
        }, qa.icon),
        UI.el('div', {
          class: 'db-quick-label',
          style: { fontSize: '0.78rem', color: 'var(--text-1)', textAlign: 'center', fontWeight: '500' }
        }, qa.label)
      ]);

      // 移动端长按 500ms
      var pressTimer = null;
      var moved = false;
      cardEl.addEventListener('touchstart', function (e) {
        moved = false;
        pressTimer = setTimeout(function () {
          if (!moved) toggleSortMode(true);
        }, 500);
      }, { passive: true });
      cardEl.addEventListener('touchmove', function () { moved = true; if (pressTimer) clearTimeout(pressTimer); });
      cardEl.addEventListener('touchend', function () { if (pressTimer) clearTimeout(pressTimer); });
      cardEl.addEventListener('touchcancel', function () { if (pressTimer) clearTimeout(pressTimer); });

      return cardEl;
    }

    function move(idx, dir) {
      var newIdx = idx + dir;
      if (newIdx < 0 || newIdx >= quickActions.length) return;
      var t = quickActions[idx];
      quickActions[idx] = quickActions[newIdx];
      quickActions[newIdx] = t;
      buildCards();
    }

    function saveOrder() {
      var keys = quickActions.map(function (q) { return q.key; });
      Dashboard.saveQuickOrder(keys);
      toggleSortMode(false);
      UI.toast('常用功能顺序已保存', 'success');
    }

    function refreshSortModeUI() {
      var btns = gridWrap.querySelectorAll('.db-quick-sort');
      var cards = gridWrap.querySelectorAll('.db-quick-card');
      btns.forEach(function (b) { b.style.display = sortMode ? 'flex' : 'none'; });
      cards.forEach(function (c, i) {
        if (sortMode) {
          c.style.borderColor = 'var(--primary)';
          c.style.background = 'var(--primary-soft)';
          c.setAttribute('href', 'javascript:;');
        } else {
          c.style.borderColor = 'var(--border)';
          c.style.background = 'var(--bg-2)';
          c.setAttribute('href', quickActions[i] ? quickActions[i].route : '#/features');
        }
      });
      sortModeHint.style.display = sortMode ? 'flex' : 'none';
    }

    function toggleSortMode(force) {
      if (typeof force === 'boolean') sortMode = force;
      else sortMode = !sortMode;
      refreshSortModeUI();
    }

    buildCards();

    root.appendChild(sortModeHint);
    root.appendChild(section);
    root.appendChild(gridWrap);
    return root;
  }

  // ========== 底部视光工具箱入口卡 ==========
  function renderToolbox() {
    return UI.el('a', {
      class: 'card',
      href: '#/features',
      style: {
        display: 'flex', alignItems: 'center', gap: '0.8rem',
        background: 'linear-gradient(135deg, var(--primary-soft), #fff8e6)',
        textDecoration: 'none', color: 'inherit'
      }
    }, [
      UI.el('div', {
        style: [
          'width:48px;height:48px;border-radius:14px;',
          'background:var(--primary);color:#fff;',
          'display:inline-flex;align-items:center;justify-content:center;',
          'font-size:1.4rem;',
          'flex-shrink:0;'
        ].join('')
      }, '🧰'),
      UI.el('div', { style: { flex: '1', minWidth: '0' } }, [
        UI.el('div', { style: { fontWeight: '600', fontSize: '1rem', color: 'var(--text-1)' } }, '视光工具箱'),
        UI.el('div', { class: 'card-subtitle', style: { marginBottom: 0, fontSize: '0.8rem' } },
          '角膜曲率换算 / PD 测量参考 / 球柱镜联合 →')
      ]),
      UI.el('span', { style: { color: 'var(--text-3)', fontSize: '1rem' } }, '›')
    ]);
  }

  // ========== 页面标题 ==========
  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }

  // ========== 媒体响应式（移动端 1 行 1 个） ==========
  function injectResponsiveCSS() {
    if (document.getElementById('dashboard-responsive-style')) return;
    var css = [
      '@media (max-width: 640px) {',
      '  .db-grid { grid-template-columns: repeat(1, 1fr) !important; }',
      '}',
      '@media (max-width: 520px) {',
      '  .db-quick-grid { grid-template-columns: repeat(2, 1fr) !important; }',
      '}',
      '@media (min-width: 641px) and (max-width: 1023px) {',
      '  .db-quick-grid { grid-template-columns: repeat(6, 1fr) !important; }',
      '}',
      '@media (min-width: 1024px) {',
      '  .db-quick-grid { grid-template-columns: repeat(6, 1fr) !important; }',
      '}',
      // warn 卡的视觉高亮（给桌面和移动端都上）
      '.db-grid-card[data-warn="true"] {',
      '  border-color: var(--danger) !important;',
      '  box-shadow: 0 0 0 1px rgba(255,77,79,0.15) inset;',
      '}',
      '.db-grid-card[data-warn="true"] .db-card-main {',
      '  color: var(--danger) !important;',
      '}',
      '.db-quick-card:active { background: var(--bg-3) !important; }',
      '.db-quick-card.is-dragging { opacity: 0.5; }'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'dashboard-responsive-style';
    style.appendChild(document.createTextNode(css));
    (document.head || document.getElementsByTagName('head')[0]).appendChild(style);
  }

  // ========== 主入口：window.Pages.dashboard(container) ==========
  function dashboard(container) {
    injectResponsiveCSS();

    // 清空容器
    if (container) container.innerHTML = '';

    // 渲染容器：container 为空则创建一个 div 返回（供测试/手动调用）
    var root = container || UI.el('div', { class: 'app-view' });

    // 取 snapshot
    var snap = Dashboard.snapshot({});
    var user = (Auth && typeof Auth.currentUser === 'function') ? Auth.currentUser() : { name: '用户', role: 'guest' };
    var hour = new Date().getHours();
    var greet = hour < 6 ? '凌晨好' : hour < 12 ? '上午好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';

    var greetCard = UI.el('div', { class: 'card' }, [
      UI.el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.6rem' } }, [
        UI.el('div', {
          style: [
            'width:40px;height:40px;border-radius:50%;',
            'background:var(--primary-soft);color:var(--primary);',
            'display:inline-flex;align-items:center;justify-content:center;font-size:1.1rem;'
          ].join('')
        }, '👋'),
        UI.el('div', null, [
          UI.el('div', { class: 'card-title', style: { marginBottom: '2px' } }, greet + '，' + (user.name || '用户')),
          UI.el('div', { class: 'card-subtitle', style: { marginBottom: 0 } },
            (snap.storeName ? '门店：' + snap.storeName + ' · ' : '') +
            new Date().toLocaleDateString('zh-CN'))
        ])
      ])
    ]);

    var children = [
      pageTitle('首页', '今日经营概览与快捷入口'),
      greetCard,
      renderTopBar(snap),
      renderGrid(snap.grid),
      renderQuickActions(snap.quickActions),
      renderToolbox()
    ];

    for (var i = 0; i < children.length; i++) {
      root.appendChild(children[i]);
    }
    return root;
  }

  // ========================================================
  // 挂载到 window.Pages
  // ========================================================
  if (!global.Pages) global.Pages = {};
  global.Pages.dashboard = dashboard;
  // 附：供 smoke 测试使用的 DOM 查询辅助
  global.Pages.dashboard._helpers = {
    renderGrid: renderGrid,
    renderQuickActions: renderQuickActions
  };

})(typeof window !== 'undefined' ? window : this);

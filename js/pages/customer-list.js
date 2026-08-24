/**
 * pages/customer-list.js —— 客户列表页
 * 暴露 window.Pages.customerList(container)
 * 依赖顺序：ui.js → storage/adapter.js → services/auth.js → services/customer.js → pages/customer-list.js
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Customer = global.Customer;

  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }

  function formatDate(ts) {
    if (ts == null) return '-';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return String(ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function formatMoney(n) {
    if (n == null || isNaN(n)) return '¥0';
    return '¥' + Number(n).toFixed(2).replace(/\.00$/, '');
  }

  function chipStyle(active) {
    var bg = active ? 'var(--primary)' : 'var(--bg-3)';
    var color = active ? '#fff' : 'var(--text-2)';
    var bd = active ? 'var(--primary)' : 'var(--border)';
    return 'display:inline-flex;align-items:center;padding:0.25rem 0.6rem;border-radius:999px;font-size:0.75rem;background:' + bg + ';color:' + color + ';border:1px solid ' + bd + ';cursor:pointer;gap:0.3rem;';
  }

  function customerList(container) {
    container = container || global.document.getElementById('view');
    if (!container) return;
    container.innerHTML = '';

    // 状态
    var state = {
      q: '',
      tags: [],          // 已选 tag（多选）
      source: '',        // 来源下拉
      page: 1,
      pageSize: 20,
      searchResult: null,
      allTags: Customer ? Customer.getAllTags() : [],
      allSources: Customer ? Customer.getAllSources() : []
    };

    // ===== 顶部：搜索 / 筛选 / 新增 =====
    var searchInput = UI.el('input', {
      class: 'form-input',
      type: 'search',
      placeholder: '搜索姓名 / 手机 / 备注 / 标签',
      value: state.q,
      oninput: function (e) { state.q = e.target.value; }
    });

    var newBtn = UI.el('button', {
      class: 'btn btn-primary',
      onclick: function () {
        if (global.location) global.location.hash = '#/customer/form';
      }
    }, [UI.el('span', null, '➕'), UI.el('span', null, '新增客户')]);

    var sourceSelect = UI.el('select', {
      class: 'form-select',
      onchange: function (e) { state.source = e.target.value; state.page = 1; render(); }
    }, [
      UI.el('option', { value: '' }, '全部来源')
    ].concat(
      state.allSources.map(function (s) {
        return UI.el('option', { value: s, attrs: { selected: state.source === s ? 'selected' : null } }, s);
      })
    ));

    // 标签 chips 容器
    var tagsWrap = UI.el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.5rem' } });
    function renderTags() {
      tagsWrap.innerHTML = '';
      var builtin = ['VIP', '渐进', '近视', '散光', 'OK镜', '高散', '干眼', '弱视', '老花'];
      var merged = builtin.slice();
      for (var i = 0; i < state.allTags.length; i++) {
        if (merged.indexOf(state.allTags[i]) < 0) merged.push(state.allTags[i]);
      }
      for (var j = 0; j < merged.length; j++) {
        (function (tag) {
          var active = state.tags.indexOf(tag) >= 0;
          var chip = UI.el('span', {
            style: chipStyle(active),
            onclick: function () {
              var idx = state.tags.indexOf(tag);
              if (idx >= 0) state.tags.splice(idx, 1);
              else state.tags.push(tag);
              state.page = 1;
              render();
            }
          }, (active ? '✓ ' : '') + tag);
          tagsWrap.appendChild(chip);
        })(merged[j]);
      }
      if (state.tags.length > 0) {
        var clearChip = UI.el('span', {
          style: chipStyle(false).replace(/cursor:pointer/, 'cursor:pointer') + 'border-style:dashed;',
          onclick: function () { state.tags = []; state.page = 1; render(); }
        }, '清除筛选');
        tagsWrap.appendChild(clearChip);
      }
    }

    // 分页
    var pagerWrap = UI.el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.6rem' } });

    function doSearch() {
      try {
        state.searchResult = Customer.search({
          q: state.q,
          tags: state.tags.length > 0 ? state.tags : null,
          source: state.source || null,
          page: state.page,
          pageSize: state.pageSize
        });
      } catch (e) {
        UI.toast('搜索失败：' + (e.message || e), 'danger');
        state.searchResult = { items: [], total: 0, page: 1, pageSize: 20, pages: 1 };
      }
    }

    var listContainer = UI.el('div', null, []);

    function renderList() {
      listContainer.innerHTML = '';
      var items = (state.searchResult && state.searchResult.items) || [];
      if (items.length === 0) {
        listContainer.appendChild(UI.el('div', { class: 'card' }, [
          UI.el('div', { class: 'empty' }, [
            UI.el('div', { class: 'empty-icon' }, '👥'),
            UI.el('div', { class: 'empty-title' }, '暂无客户'),
            UI.el('div', { class: 'empty-sub' }, '点击右上角新增，录入第一位客户档案')
          ])
        ]));
        return;
      }

      for (var i = 0; i < items.length; i++) {
        var c = items[i];
        var ageStr = c.age != null ? (c.age + '岁') : '';
        var genderAge = (c.gender || '') + (c.gender && ageStr ? ' · ' : '') + ageStr;

        var tagsRow = UI.el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.4rem' } });
        if (Array.isArray(c.tags) && c.tags.length > 0) {
          for (var t = 0; t < c.tags.length; t++) {
            tagsRow.appendChild(UI.el('span', {
              style: 'display:inline-block;padding:0.1rem 0.5rem;border-radius:999px;font-size:0.7rem;background:var(--primary-soft);color:var(--primary);'
            }, c.tags[t]));
          }
        }

        var detailBtn = UI.el('button', {
          class: 'btn btn-ghost',
          style: { padding: '0.35rem 0.6rem', minHeight: 'auto', fontSize: '0.8rem' },
          onclick: function (id) { return function () {
            if (global.location) global.location.hash = '#/customer/detail/' + id;
          }; }(c.id)
        }, '详情');
        var optometryBtn = UI.el('button', {
          class: 'btn btn-ghost',
          style: { padding: '0.35rem 0.6rem', minHeight: 'auto', fontSize: '0.8rem' },
          onclick: function (id, name) { return function () {
            UI.toast('为「' + name + '」开验光单（占位）', 'warning');
            // 预留路由：#/optometry/form?customerId=xxx
            if (global.location) global.location.hash = '#/optometry/form';
          }; }(c.id, c.name)
        }, '验光');
        var orderBtn = UI.el('button', {
          class: 'btn btn-primary',
          style: { padding: '0.35rem 0.6rem', minHeight: 'auto', fontSize: '0.8rem' },
          onclick: function (id, name) { return function () {
            UI.toast('为「' + name + '」快速开单（占位）', 'warning');
            if (global.location) global.location.hash = '#/order/form';
          }; }(c.id, c.name)
        }, '开单');

        var quickBtns = UI.el('div', { style: { display: 'flex', gap: '0.4rem', marginTop: '0.6rem' } }, [
          orderBtn, optometryBtn, detailBtn
        ]);

        var line2 = UI.el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: '0.3rem', fontSize: '0.85rem', color: 'var(--text-2)' } }, [
          UI.el('span', null, '📱 ' + (c.phone || '-')),
          UI.el('span', null, genderAge || '')
        ]);

        var line3 = UI.el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.35rem', fontSize: '0.8rem', color: 'var(--text-3)' } }, [
          UI.el('span', null, '累计消费: ' + formatMoney(c.totalSpent)),
          UI.el('span', null, '最近到店: ' + formatDate(c.lastVisitAt))
        ]);

        var card = UI.el('div', { class: 'card', style: { marginBottom: '0.6rem' } }, [
          UI.el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } }, [
            UI.el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.6rem' } }, [
              UI.el('div', { style: 'width:40px;height:40px;border-radius:50%;background:var(--primary-soft);color:var(--primary);display:inline-flex;align-items:center;justify-content:center;font-size:1.1rem;font-weight:600;' }, (c.name || '?').charAt(0)),
              UI.el('div', null, [
                UI.el('div', { style: { fontWeight: '600', color: 'var(--text-1)' } }, c.name),
                line2
              ])
            ]),
            c.source ? UI.el('span', { style: 'font-size:0.7rem;color:var(--text-3);background:var(--bg-3);padding:0.15rem 0.4rem;border-radius:6px;' }, c.source) : null
          ]),
          line3,
          tagsRow,
          quickBtns
        ]);

        listContainer.appendChild(card);
      }
    }

    function renderPager() {
      pagerWrap.innerHTML = '';
      var r = state.searchResult || { page: 1, pages: 1, total: 0 };
      var info = UI.el('div', { style: { fontSize: '0.8rem', color: 'var(--text-3)' } },
        '共 ' + r.total + ' 条 · 第 ' + r.page + '/' + Math.max(1, r.pages) + ' 页');
      var btns = UI.el('div', { style: { display: 'flex', gap: '0.35rem' } });
      var prevBtn = UI.el('button', {
        class: 'btn btn-ghost',
        style: { padding: '0.35rem 0.7rem', minHeight: 'auto', fontSize: '0.8rem' },
        attrs: { disabled: r.page <= 1 ? 'disabled' : null },
        onclick: function () { if (r.page > 1) { state.page = r.page - 1; render(); } }
      }, '上一页');
      var nextBtn = UI.el('button', {
        class: 'btn btn-ghost',
        style: { padding: '0.35rem 0.7rem', minHeight: 'auto', fontSize: '0.8rem' },
        attrs: { disabled: r.page >= r.pages ? 'disabled' : null },
        onclick: function () { if (r.page < r.pages) { state.page = r.page + 1; render(); } }
      }, '下一页');
      btns.appendChild(prevBtn);
      btns.appendChild(nextBtn);
      pagerWrap.appendChild(info);
      pagerWrap.appendChild(btns);
    }

    function render() {
      doSearch();
      renderTags();
      renderList();
      renderPager();
    }

    // 搜索回车即时搜索
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        state.page = 1;
        render();
      }
    });

    // 搜索按钮（加一个放大镜按钮在输入框旁边）
    var searchBtn = UI.el('button', {
      class: 'btn btn-ghost',
      style: { padding: '0 1rem', minHeight: '42px' },
      onclick: function () { state.page = 1; render(); }
    }, '🔍');

    var searchRow = UI.el('div', { style: { display: 'flex', gap: '0.5rem', alignItems: 'center' } }, [
      searchInput, searchBtn, newBtn
    ]);

    var filterCard = UI.el('div', { class: 'card' }, [
      searchRow,
      UI.el('div', { style: { marginTop: '0.6rem' } }, [
        UI.el('div', { style: { fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: '0.3rem' } }, '来源'),
        sourceSelect
      ]),
      UI.el('div', null, [
        UI.el('div', { style: { fontSize: '0.8rem', color: 'var(--text-2)', marginTop: '0.3rem' } }, '标签筛选（多选）'),
        tagsWrap
      ]),
      pagerWrap
    ]);

    container.appendChild(pageTitle('客户列表', '客户档案查询、搜索与编辑'));
    container.appendChild(filterCard);
    container.appendChild(listContainer);

    // 首次渲染
    render();
  }

  // 注册到 window.Pages
  if (!global.Pages) global.Pages = {};
  global.Pages.customerList = customerList;

})(typeof window !== 'undefined' ? window : this);

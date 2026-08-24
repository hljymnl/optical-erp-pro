/**
 * pages/optometry-list.js —— 验光列表页
 * 暴露 window.Pages.optometryList(container)
 * 搜索：客户名/手机、验光师、类型、日期范围；分页；行按钮
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Prescription = global.Prescription;
  var StorageAdapter = global.StorageAdapter;

  var state = {
    q: '',
    optometristId: '',
    type: '',
    dateFrom: '',
    dateTo: '',
    page: 1,
    pageSize: 10
  };

  var Pages = global.Pages || (global.Pages = {});

  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }

  function fmtDate(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return String(ts);
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function fmtEye(r, side) {
    var e = r && r[side];
    if (!e) return '—';
    return 'S:' + (e.S != null ? e.S : '?') +
      '  C:' + (e.C != null ? e.C : '?') +
      '  AX:' + (e.AX != null ? e.AX : '?');
  }

  function optometristsList() {
    try {
      var sa = StorageAdapter.getInstance();
      var res = sa.list('employees', {
        storeId: 'store_main',
        where: { role: 'optometrist' }
      });
      return res.items || [];
    } catch (e) { return []; }
  }

  function customerMap(ids) {
    var map = {};
    try {
      var sa = StorageAdapter.getInstance();
      ids.forEach(function (id) {
        if (map[id]) return;
        var c = sa.get('customers', id);
        if (c) map[id] = c;
      });
    } catch (e) {}
    return map;
  }

  Pages.optometryList = function (container) {
    state.page = 1;
    render();

    function render() {
      container.innerHTML = '';
      var optometrists = optometristsList();

      // 顶部：标题 + 新增按钮
      var headRow = UI.el('div', {
        style: 'display:flex;align-items:center;justify-content:space-between;margin-bottom:0.8rem;gap:0.5rem;'
      }, [
        pageTitle('验光记录', '搜索、查看、编辑验光处方单'),
        UI.el('button', {
          class: 'btn btn-primary',
          onclick: function () { global.location.hash = '#/optometry/form'; }
        }, '➕ 新开验光')
      ]);
      container.appendChild(headRow);

      // 搜索过滤卡
      var filterCard = buildFilterCard(optometrists);
      container.appendChild(filterCard);

      // 列表卡片
      var listCard = buildListCard();
      container.appendChild(listCard);
    }

    function buildFilterCard(optometrists) {
      // 搜索框
      var qInput = UI.el('input', {
        class: 'form-input', type: 'text',
        placeholder: '搜索：客户姓名 / 手机号',
        value: state.q
      });
      qInput.addEventListener('input', function () { state.q = this.value; });

      // 验光师下拉
      var optoOptions = [UI.el('option', { value: '' }, '全部验光师')];
      optometrists.forEach(function (e) {
        optoOptions.push(UI.el('option', { value: e.id }, e.name));
      });
      var optoSel = UI.el('select', {
        class: 'form-input',
        value: state.optometristId
      }, optoOptions);
      optoSel.value = state.optometristId;
      optoSel.addEventListener('change', function () { state.optometristId = this.value; });

      // 验光类型下拉
      var typeLabels = Prescription.typeLabels || {};
      var typeOptions = [UI.el('option', { value: '' }, '全部类型')];
      Object.keys(typeLabels).forEach(function (k) {
        typeOptions.push(UI.el('option', { value: k }, typeLabels[k]));
      });
      var typeSel = UI.el('select', { class: 'form-input' }, typeOptions);
      typeSel.value = state.type;
      typeSel.addEventListener('change', function () { state.type = this.value; });

      // 日期范围
      var dateFrom = UI.el('input', {
        class: 'form-input', type: 'date',
        value: state.dateFrom
      });
      dateFrom.addEventListener('change', function () { state.dateFrom = this.value; });
      var dateTo = UI.el('input', {
        class: 'form-input', type: 'date',
        value: state.dateTo
      });
      dateTo.addEventListener('change', function () { state.dateTo = this.value; });

      var searchBtn = UI.el('button', {
        class: 'btn btn-primary',
        onclick: function () { state.page = 1; replaceList(); }
      }, '🔍 搜索');
      var resetBtn = UI.el('button', {
        class: 'btn',
        style: 'margin-left:0.5rem;',
        onclick: function () {
          state.q = ''; state.optometristId = ''; state.type = '';
          state.dateFrom = ''; state.dateTo = ''; state.page = 1;
          render();
        }
      }, '重置');

      var row1 = UI.el('div', {
        style: 'display:grid;grid-template-columns:2fr 1fr 1fr;gap:0.5rem;margin-bottom:0.5rem;'
      }, [qInput, optoSel, typeSel]);
      var row2 = UI.el('div', {
        style: 'display:grid;grid-template-columns:1fr 1fr auto auto;gap:0.5rem;align-items:center;'
      }, [dateFrom, dateTo, searchBtn, resetBtn]);

      return UI.el('div', { class: 'card', style: 'margin-bottom:0.8rem;' }, [
        UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '筛选条件'),
        row1, row2
      ]);
    }

    function buildListCard() {
      var res = Prescription.list({
        q: state.q,
        optometristId: state.optometristId || undefined,
        type: state.type || undefined,
        dateFrom: state.dateFrom || undefined,
        dateTo: state.dateTo || undefined,
        page: state.page,
        pageSize: state.pageSize
      });

      var items = res.items || [];
      var custIds = items.map(function (r) { return r.customerId; });
      var cMap = customerMap(custIds);

      if (items.length === 0) {
        return UI.el('div', { class: 'card' }, [
          UI.el('div', { class: 'empty' }, [
            UI.el('div', { class: 'empty-icon' }, '🔬'),
            UI.el('div', { class: 'empty-title' }, '暂无验光记录'),
            UI.el('div', { class: 'empty-sub' }, '点击「新开验光」创建第一张处方单')
          ])
        ]);
      }

      // 表头
      var headTr = UI.el('tr', null, [
        UI.el('th', null, '客户'),
        UI.el('th', null, '类型'),
        UI.el('th', null, '验光师'),
        UI.el('th', null, '右眼(OD)'),
        UI.el('th', null, '左眼(OS)'),
        UI.el('th', null, '验光日期'),
        UI.el('th', null, '操作')
      ]);

      // 行
      var trs = items.map(function (r) {
        var cust = cMap[r.customerId];
        var custCell = UI.el('div', null, [
          UI.el('div', { style: 'font-weight:600;' }, cust ? cust.name : '(id:' + r.customerId + ')'),
          UI.el('div', { class: 'card-subtitle', style: 'margin-bottom:0;' },
            (cust && cust.phone ? cust.phone : '') + '  v' + (r.version || 1))
        ]);
        var typeText = r.typeLabel || (Prescription.typeLabels && Prescription.typeLabels[r.type]) || r.type || '—';
        var odText = fmtEye(r, 'od');
        var osText = fmtEye(r, 'os');

        var detailBtn = UI.el('button', {
          class: 'btn', style: 'font-size:0.75rem;padding:0.25rem 0.5rem;margin-right:0.25rem;',
          onclick: function () { global.location.hash = '#/optometry/detail/' + r.id; }
        }, '详情');
        var editBtn = UI.el('button', {
          class: 'btn btn-primary', style: 'font-size:0.75rem;padding:0.25rem 0.5rem;margin-right:0.25rem;',
          onclick: function () { global.location.hash = '#/optometry/form/' + r.id; }
        }, '编辑');
        var histBtn = UI.el('button', {
          class: 'btn', style: 'font-size:0.75rem;padding:0.25rem 0.5rem;margin-right:0.25rem;',
          onclick: function () {
            global.location.hash = '#/optometry/detail/' + r.id;
            UI.toast('已进入详情页，可在顶部选择历史版本对比', 'info');
          }
        }, '对比历史');
        var aiBtn = UI.el('button', {
          class: 'btn', style: 'font-size:0.75rem;padding:0.25rem 0.5rem;background:#fff7e6;color:#d46b08;border:1px solid #ffd591;',
          onclick: function () { UI.toast('AI 复核功能开发中，敬请期待', 'warning'); }
        }, '🤖 AI 复核');

        var actionsCell = UI.el('div', {
          style: 'display:flex;flex-wrap:wrap;gap:2px;min-width:220px;'
        }, [detailBtn, editBtn, histBtn, aiBtn]);

        return UI.el('tr', null, [
          UI.el('td', null, custCell),
          UI.el('td', null, typeText),
          UI.el('td', null, r.optometrist || '—'),
          UI.el('td', null, UI.el('div', { style: 'font-family:monospace;font-size:0.78rem;line-height:1.5;' }, odText)),
          UI.el('td', null, UI.el('div', { style: 'font-family:monospace;font-size:0.78rem;line-height:1.5;' }, osText)),
          UI.el('td', null, r.date || fmtDate(r.createdAt)),
          UI.el('td', null, actionsCell)
        ]);
      });

      var thead = UI.el('thead', null, headTr);
      var tbody = UI.el('tbody', null, trs);
      var table = UI.el('table', {
        class: 'data-table',
        style: 'width:100%;border-collapse:collapse;font-size:0.85rem;'
      }, [thead, tbody]);

      // 分页
      var pagination = buildPagination(res);

      var infoBar = UI.el('div', {
        style: 'font-size:0.78rem;color:#888;margin-bottom:0.4rem;'
      }, '共 ' + res.total + ' 条，当前第 ' + res.page + ' / ' + res.totalPages + ' 页');

      return UI.el('div', { class: 'card' }, [infoBar, table, pagination]);
    }

    function buildPagination(res) {
      var btns = [];
      var pages = [];
      var cur = res.page;
      var total = res.totalPages;
      var i;

      // 首页
      btns.push(UI.el('button', {
        class: 'btn',
        style: 'padding:0.25rem 0.5rem;margin-right:0.25rem;',
        disabled: cur <= 1,
        onclick: function () { state.page = 1; replaceList(); }
      }, '«'));
      btns.push(UI.el('button', {
        class: 'btn',
        style: 'padding:0.25rem 0.5rem;margin-right:0.25rem;',
        disabled: cur <= 1,
        onclick: function () { state.page = cur - 1; replaceList(); }
      }, '‹'));

      // 页码（最多显示 7 个）
      var start = Math.max(1, cur - 3);
      var end = Math.min(total, start + 6);
      start = Math.max(1, end - 6);
      for (i = start; i <= end; i++) {
        pages.push(i);
      }
      pages.forEach(function (p) {
        var cls = 'btn';
        if (p === cur) cls += ' btn-primary';
        btns.push(UI.el('button', {
          class: cls,
          style: 'padding:0.25rem 0.55rem;margin-right:0.25rem;min-width:32px;',
          onclick: function () { state.page = p; replaceList(); }
        }, String(p)));
      });

      btns.push(UI.el('button', {
        class: 'btn',
        style: 'padding:0.25rem 0.5rem;margin-right:0.25rem;',
        disabled: cur >= total,
        onclick: function () { state.page = cur + 1; replaceList(); }
      }, '›'));
      btns.push(UI.el('button', {
        class: 'btn',
        style: 'padding:0.25rem 0.5rem;',
        disabled: cur >= total,
        onclick: function () { state.page = total; replaceList(); }
      }, '»'));

      return UI.el('div', {
        style: 'display:flex;align-items:center;justify-content:space-between;margin-top:0.8rem;flex-wrap:wrap;gap:0.4rem;'
      }, [
        UI.el('div', null, btns),
        UI.el('div', { style: 'font-size:0.78rem;color:#888;' },
          '每页 ' + state.pageSize + ' 条')
      ]);
    }

    // 局部刷新列表（不重建 filter）
    function replaceList() {
      var oldCard = container.querySelector('.card:last-child');
      var newCard = buildListCard();
      if (oldCard && newCard) {
        oldCard.parentNode.replaceChild(newCard, oldCard);
      } else {
        render();
      }
    }
  };
})(typeof window !== 'undefined' ? window : this);

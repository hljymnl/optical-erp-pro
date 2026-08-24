/**
 * order-list.js —— 订单列表页
 * 暴露 window.Pages.orderList(container)
 * 功能：状态 Tabs、搜索、分页、行按钮（详情/退款/换货/打印/到下一状态）
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Order = global.Order;
  var Pages = global.Pages || (global.Pages = {});

  var STATUS_TABS = [
    { key: null, label: '全部', cls: '' },
    { key: 'draft', label: '草稿', cls: 'is-info' },
    { key: 'opened', label: '已开单', cls: 'is-primary' },
    { key: 'processing', label: '制作中', cls: 'is-warning' },
    { key: 'ready', label: '待取镜', cls: 'is-warning' },
    { key: 'picked', label: '已取镜', cls: 'is-success' },
    { key: 'refunded', label: '已退款', cls: 'is-danger' }
  ];

  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }

  function money(n) { return '¥' + (Number(n || 0)).toFixed(2); }
  function fmtDate(ts) {
    if (!ts) return '-';
    var d = new Date(ts);
    function p(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
      ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function statusBadge(status) {
    var label = Order.STATUS_LABEL[status] || status || '-';
    var map = {
      draft: 'badge is-info',
      opened: 'badge is-primary',
      processing: 'badge is-warning',
      ready: 'badge is-warning',
      picked: 'badge is-success',
      refunded: 'badge is-danger'
    };
    return UI.el('span', { class: map[status] || 'badge' }, label);
  }

  function nextStatusOption(status) {
    if (!status) return null;
    var flow = Order.STATUS_FLOW[status] || [];
    // 只推荐正向状态（排除 refunded）
    for (var i = 0; i < flow.length; i++) {
      if (flow[i] !== 'refunded') return flow[i];
    }
    return null;
  }

  Pages.orderList = function (container) {
    var state = {
      status: null,
      q: '',
      page: 1,
      pageSize: 10
    };

    // 顶栏
    var searchInput = UI.el('input', {
      class: 'form-input', type: 'search',
      placeholder: '搜索订单号/客户名/商品...',
      style: { flex: '1' }
    });
    var searchBtn = UI.el('button', { class: 'btn btn-primary', type: 'button' }, '搜索');
    var newBtn = UI.el('a', {
      class: 'btn btn-success',
      href: '#/order/form',
      style: { marginLeft: '8px' }
    }, '+ 新开单');

    var searchRow = UI.el('div', { style: {
      display: 'flex', gap: '8px', alignItems: 'center',
      marginBottom: '12px'
    } }, [searchInput, searchBtn, newBtn]);

    // Tabs
    var tabBar = UI.el('div', { class: 'tabs', style: { marginBottom: '12px' } });
    function renderTabs() {
      tabBar.innerHTML = '';
      STATUS_TABS.forEach(function (tab) {
        var active = (state.status === tab.key);
        var cls = 'tab' + (active ? ' is-active' : '');
        var a = UI.el('a', {
          class: cls, href: 'javascript:;',
          onclick: function () {
            state.status = tab.key;
            state.page = 1;
            renderList();
          }
        }, tab.label);
        tabBar.appendChild(a);
      });
    }

    // 列表区域
    var listWrap = UI.el('div', { class: 'card' });
    var emptyBox = UI.el('div', { class: 'empty', style: { padding: '2rem 0' } }, [
      UI.el('div', { class: 'empty-icon' }, '📋'),
      UI.el('div', { class: 'empty-title' }, '暂无订单'),
      UI.el('div', { class: 'empty-sub' }, '点击右上角 "新开单" 创建第一笔订单')
    ]);

    // 分页
    var pager = UI.el('div', {
      style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px' }
    });

    function fmtCustomer(order) {
      if (!order.customerId) return '散客';
      try {
        var sa = global.StorageAdapter.getInstance();
        var c = sa.get('customers', order.customerId);
        if (c) return c.name + (c.phone ? ' · ' + c.phone : '');
      } catch (e) { /* ignore */ }
      return order.customerId;
    }

    function rowActions(order, tbody) {
      var actions = [];
      // 详情
      actions.push(UI.el('a', {
        class: 'btn btn-primary btn-sm', href: '#/order/detail/' + order.id,
        style: { marginRight: '4px' }
      }, '详情'));
      // 到下一状态
      var next = nextStatusOption(order.status);
      if (next) {
        actions.push(UI.el('button', {
          class: 'btn btn-success btn-sm',
          style: { marginRight: '4px' },
          onclick: function () {
            UI.confirm('确认将订单流转为: ' + (Order.STATUS_LABEL[next] || next) + ' ?').then(function (yes) {
              if (!yes) return;
              try {
                Order.setStatus(order.id, next);
                UI.toast('状态已更新: ' + Order.STATUS_LABEL[next], 'success');
                renderList();
              } catch (err) {
                UI.toast('流转失败: ' + (err && err.message ? err.message : err), 'danger');
              }
            });
          }
        }, '→ ' + (Order.STATUS_LABEL[next] || next)));
      }
      // 退款
      if (order.status !== 'refunded' && order.status !== 'draft') {
        actions.push(UI.el('button', {
          class: 'btn btn-danger btn-sm',
          style: { marginRight: '4px' },
          onclick: function () {
            UI.confirm('确定退款该订单？会自动回补库存并冲减业绩！').then(function (yes) {
              if (!yes) return;
              try {
                Order.refund(order.id, '列表操作退款');
                UI.toast('退款成功', 'success');
                renderList();
              } catch (err) {
                UI.toast('退款失败: ' + (err && err.message ? err.message : err), 'danger');
              }
            });
          }
        }, '退款'));
      }
      // 换货
      if (order.status !== 'refunded' && order.status !== 'draft') {
        actions.push(UI.el('button', {
          class: 'btn btn-warning btn-sm',
          style: { marginRight: '4px' },
          onclick: function () {
            UI.confirm('确定换货？原单将退款，并生成新草稿（含相同明细）。').then(function (yes) {
              if (!yes) return;
              try {
                var newId = Order.exchange(order.id);
                UI.toast('换货成功，新草稿: ' + newId, 'success');
                setTimeout(function () {
                  global.location.hash = '#/order/form/' + newId;
                }, 500);
              } catch (err) {
                UI.toast('换货失败: ' + (err && err.message ? err.message : err), 'danger');
              }
            });
          }
        }, '换货'));
      }
      // 打印
      actions.push(UI.el('button', {
        class: 'btn btn-sm',
        style: { borderColor: '#bbb', color: '#333' },
        onclick: function () {
          try {
            var html = Order.receiptHTML(order.id);
            var w = window.open('', '_blank', 'width=420,height=680');
            if (w) {
              w.document.open();
              w.document.write(html);
              w.document.close();
              setTimeout(function () { try { w.print(); } catch (e) { /* ignore */ } }, 300);
            } else {
              UI.toast('弹窗被拦截，请允许弹窗', 'warning');
            }
          } catch (err) {
            UI.toast('打印失败: ' + (err && err.message ? err.message : err), 'danger');
          }
        }
      }, '打印'));
      return UI.el('div', { style: { whiteSpace: 'nowrap' } }, actions);
    }

    function renderList() {
      renderTabs();
      listWrap.innerHTML = '';
      try {
        var res = Order.list({
          status: state.status,
          storeId: null,
          page: state.page,
          pageSize: state.pageSize
        });
        var items = res && res.items ? res.items : [];
        var total = res && typeof res.total === 'number' ? res.total : items.length;

        // q 搜索：二次过滤（简易）
        var q = state.q.trim().toLowerCase();
        if (q) {
          items = items.filter(function (o) {
            var s = [
              o.id, o.customerId,
              (o.items || []).map(function (i) { return i.name + ' ' + i.sku; }).join(' '),
              fmtCustomer(o)
            ].join(' ').toLowerCase();
            return s.indexOf(q) >= 0;
          });
          total = items.length;
        }

        if (!items.length) {
          listWrap.appendChild(emptyBox);
        } else {
          var table = UI.el('table', {
            class: 'data-table',
            style: { width: '100%', borderCollapse: 'collapse', fontSize: '13px' }
          });
          var thead = UI.el('thead', null, UI.el('tr', null, [
            UI.el('th', { style: thStyle() }, '单号'),
            UI.el('th', { style: thStyle() }, '客户'),
            UI.el('th', { style: thStyle() }, '商品'),
            UI.el('th', { style: thStyle(), attrs: { align: 'right' } }, '合计'),
            UI.el('th', { style: thStyle(), attrs: { align: 'right' } }, '已付'),
            UI.el('th', { style: thStyle() }, '状态'),
            UI.el('th', { style: thStyle() }, '开单时间'),
            UI.el('th', { style: thStyle() }, '操作')
          ]));
          function thStyle() { return 'text-align:left;padding:8px 6px;border-bottom:1px solid #e5e7eb;background:#f9fafb;'; }
          var tbody = UI.el('tbody');
          items.forEach(function (o) {
            var tr = UI.el('tr', { style: 'border-bottom:1px dashed #eee;' });
            var itemSum = (o.items || []).length;
            var itemNames = (o.items || []).slice(0, 2).map(function (i) { return i.name; }).join('、');
            if (itemSum > 2) itemNames += ' 等' + itemSum + '项';
            tr.appendChild(UI.el('td', { style: 'padding:8px 6px;font-size:12px;word-break:break-all;max-width:110px;' },
              UI.el('a', { href: '#/order/detail/' + o.id, style: 'color:#36c;text-decoration:none;' },
                (o.id || '').slice(0, 14) + '…')));
            tr.appendChild(UI.el('td', { style: 'padding:8px 6px;' }, fmtCustomer(o)));
            tr.appendChild(UI.el('td', { style: 'padding:8px 6px;' }, itemNames || '-'));
            tr.appendChild(UI.el('td', { style: 'padding:8px 6px;text-align:right;' }, money(o.totalAmount)));
            tr.appendChild(UI.el('td', { style: 'padding:8px 6px;text-align:right;' }, money(o.paidAmount)));
            tr.appendChild(UI.el('td', { style: 'padding:8px 6px;' }, statusBadge(o.status)));
            tr.appendChild(UI.el('td', { style: 'padding:8px 6px;font-size:12px;color:#666;' }, fmtDate(o.createdAt)));
            tr.appendChild(UI.el('td', { style: 'padding:8px 6px;' }, rowActions(o, tbody)));
            tbody.appendChild(tr);
          });
          table.appendChild(thead);
          table.appendChild(tbody);
          listWrap.appendChild(table);
        }

        // 分页
        pager.innerHTML = '';
        var totalPages = Math.max(1, Math.ceil(total / state.pageSize));
        var info = UI.el('span', { style: { fontSize: '12px', color: '#666' } },
          '共 ' + total + ' 条 · 第 ' + state.page + '/' + totalPages + ' 页');
        var btns = UI.el('div');
        var prev = UI.el('button', {
          class: 'btn btn-sm',
          style: { marginRight: '4px' },
          attrs: state.page <= 1 ? { disabled: 'disabled' } : null,
          onclick: function () {
            if (state.page <= 1) return;
            state.page--;
            renderList();
          }
        }, '上一页');
        var next = UI.el('button', {
          class: 'btn btn-sm',
          attrs: state.page >= totalPages ? { disabled: 'disabled' } : null,
          onclick: function () {
            if (state.page >= totalPages) return;
            state.page++;
            renderList();
          }
        }, '下一页');
        btns.appendChild(prev);
        btns.appendChild(next);
        pager.appendChild(info);
        pager.appendChild(btns);

      } catch (err) {
        listWrap.appendChild(UI.el('div', {
          style: 'padding:20px;color:#c00;text-align:center;'
        }, '加载失败: ' + (err && err.message ? err.message : err)));
      }
    }

    searchBtn.addEventListener('click', function () {
      state.q = searchInput.value || '';
      state.page = 1;
      renderList();
    });
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { state.q = searchInput.value || ''; state.page = 1; renderList(); }
    });

    // 挂载
    var root = UI.el('div');
    root.appendChild(pageTitle('订单列表', '销售订单查询与状态跟进'));
    root.appendChild(searchRow);
    root.appendChild(tabBar);
    root.appendChild(listWrap);
    root.appendChild(pager);

    if (container) {
      container.innerHTML = '';
      container.appendChild(root);
    }
    renderList();
    return root;
  };

})(typeof window !== 'undefined' ? window : this);

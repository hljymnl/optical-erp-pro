/**
 * order-detail.js —— 订单详情页
 * 暴露 window.Pages.orderDetail(container, id)
 * 包含：状态条（彩色进度）、状态流转按钮
 *       基本信息（客户/员工/门店/开单时间）、明细表格、支付表格、合计
 *       退款/换货按钮（二次确认）、打印小票按钮（window.print 的 receiptHTML 新窗口）
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var OrderSvc = global.Order;
  var Pages = global.Pages || (global.Pages = {});

  var FLOW = ['draft', 'opened', 'processing', 'ready', 'picked'];
  var FLOW_COLOR = {
    draft: '#9ca3af', opened: '#3b82f6', processing: '#f59e0b',
    ready: '#f59e0b', picked: '#10b981', refunded: '#ef4444'
  };
  var FLOW_LABEL = {
    draft: '草稿', opened: '已开单', processing: '制作中',
    ready: '待取镜', picked: '已取镜', refunded: '已退款'
  };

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
  function adapter() { return global.StorageAdapter.getInstance(); }

  Pages.orderDetail = function (container, id) {
    var order = null;
    try { order = OrderSvc.get(id); } catch (e) { /* ignore */ }

    var root = UI.el('div');
    if (!order) {
      root.appendChild(pageTitle('订单详情', '订单不存在'));
      root.appendChild(UI.el('div', { class: 'card', style: 'padding:24px;text-align:center;color:#c00;' },
        '订单 ID 无效或已被删除: ' + id));
      if (container) { container.innerHTML = ''; container.appendChild(root); }
      return root;
    }

    var body = UI.el('div');
    function render() {
      order = OrderSvc.get(id);
      body.innerHTML = '';
      // 标题
      var title = pageTitle('订单详情',
        '单号：' + order.id +
        (order.refunded ? '（已退款）' : '') +
        (order.exchangeToOrderId ? ' · 换货至新单' : ''));
      // 替换标题：重建 head
      if (root.firstChild) root.removeChild(root.firstChild);
      root.insertBefore(title, body);

      // 操作按钮栏（顶部）
      var actionBar = UI.el('div', { class: 'card', style: 'padding:10px 12px;margin-bottom:12px;' +
        'display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between;' });

      var leftAct = UI.el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;' });
      var rightAct = UI.el('div', { style: 'display:flex;gap:8px;' });

      // 返回 & 编辑
      leftAct.appendChild(UI.el('a', {
        class: 'btn', href: '#/order/list',
        style: 'border-color:#bbb;color:#333;'
      }, '← 列表'));
      if (order.status === 'draft' || order.status === 'opened') {
        leftAct.appendChild(UI.el('a', {
          class: 'btn btn-primary', href: '#/order/form/' + order.id
        }, '✎ 编辑'));
      }
      if (order.exchangeToOrderId) {
        leftAct.appendChild(UI.el('a', {
          class: 'btn btn-warning', href: '#/order/detail/' + order.exchangeToOrderId
        }, '查看换货单 →'));
      }

      // 打印
      rightAct.appendChild(UI.el('button', {
        class: 'btn', style: 'border-color:#2563eb;color:#2563eb;',
        onclick: function () {
          try {
            var html = OrderSvc.receiptHTML(order.id);
            var w = window.open('', '_blank', 'width=420,height=680');
            if (w) {
              w.document.open();
              w.document.write(html);
              w.document.close();
              setTimeout(function () { try { w.print(); } catch (e) { /* ignore */ } }, 300);
            } else {
              UI.toast('弹窗被拦截，请允许弹窗', 'warning');
            }
          } catch (e) {
            UI.toast('打印失败: ' + (e && e.message || e), 'danger');
          }
        }
      }, '🖨 打印小票'));

      // 换货
      if (order.status !== 'refunded' && order.status !== 'draft') {
        rightAct.appendChild(UI.el('button', {
          class: 'btn btn-warning',
          onclick: function () {
            UI.confirm('确认换货？\n原单将自动退款并生成新草稿（含相同明细）。').then(function (yes) {
              if (!yes) return;
              try {
                var newId = OrderSvc.exchange(order.id);
                UI.toast('换货成功！新草稿单号: ' + newId, 'success');
                setTimeout(function () {
                  global.location.hash = '#/order/form/' + newId;
                }, 500);
              } catch (err) {
                UI.toast('换货失败: ' + (err && err.message || err), 'danger');
              }
            });
          }
        }, '🔁 换货'));
      }

      // 退款
      if (order.status !== 'refunded' && order.status !== 'draft') {
        rightAct.appendChild(UI.el('button', {
          class: 'btn btn-danger',
          onclick: function () {
            UI.confirm('⚠️ 确认退款该订单？\n操作将：\n① 每一项明细回补库存\n② 本单业绩标记为已冲减（refunded=true）').then(function (yes) {
              if (!yes) return;
              var reason = window.prompt('请输入退款原因（可选）', '') || '';
              try {
                OrderSvc.refund(order.id, reason);
                UI.toast('退款成功', 'success');
                render();
              } catch (err) {
                UI.toast('退款失败: ' + (err && err.message || err), 'danger');
              }
            });
          }
        }, '💸 退款'));
      }

      actionBar.appendChild(leftAct);
      actionBar.appendChild(rightAct);
      body.appendChild(actionBar);

      // 状态条（彩色进度）
      body.appendChild(renderStatusBar());

      // 基本信息
      body.appendChild(renderInfoCard());

      // 明细表格
      body.appendChild(renderItemsCard());

      // 支付 + 合计
      body.appendChild(renderPayAndTotalCard());

      // 备注/退款原因
      if (order.remark || order.refundReason) {
        var remCard = UI.el('div', { class: 'card', style: 'padding:12px;' });
        remCard.appendChild(UI.el('div', { style: 'font-weight:700;margin-bottom:4px;' }, '备注'));
        if (order.remark) remCard.appendChild(UI.el('div', { style: 'color:#555;' }, order.remark));
        if (order.refundReason) remCard.appendChild(UI.el('div', { style: 'color:#c00;margin-top:4px;' },
          '退款原因: ' + order.refundReason));
        body.appendChild(remCard);
      }
    }

    // 状态条
    function renderStatusBar() {
      var card = UI.el('div', { class: 'card', style: 'padding:14px;' });
      var label = UI.el('div', {
        style: 'display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;'
      });
      var curIdx = FLOW.indexOf(order.status);
      var refunded = order.status === 'refunded';
      var statusTitle = UI.el('span', {
        style: 'font-size:15px;font-weight:700;color:' +
          (refunded ? FLOW_COLOR.refunded : (curIdx >= 0 ? FLOW_COLOR[FLOW[curIdx]] : '#666')) + ';'
      }, refunded ? '已退款' : (FLOW_LABEL[order.status] || order.status));
      label.appendChild(statusTitle);
      label.appendChild(UI.el('span', { style: 'font-size:12px;color:#666;' },
        '开单: ' + fmtDate(order.createdAt) +
        (order.pickedAt ? ' · 取件: ' + fmtDate(order.pickedAt) : '') +
        (order.refundedAt ? ' · 退款: ' + fmtDate(order.refundedAt) : '')));
      card.appendChild(label);

      // 进度条
      var bar = UI.el('div', { style: 'position:relative;height:10px;background:#f0f0f0;border-radius:6px;' });
      if (refunded) {
        var redLine = UI.el('div', { style: 'position:absolute;inset:0;background:' + FLOW_COLOR.refunded + ';border-radius:6px;' });
        bar.appendChild(redLine);
      } else if (curIdx >= 0) {
        var pct = Math.max(0, Math.min(100, (curIdx / (FLOW.length - 1)) * 100));
        var line = UI.el('div', {
          style: 'position:absolute;left:0;top:0;bottom:0;width:' + pct + '%;background:linear-gradient(90deg,#3b82f6,#10b981);border-radius:6px;transition:width .3s;'
        });
        bar.appendChild(line);
      }
      card.appendChild(bar);

      // 节点
      var nodes = UI.el('div', {
        style: 'position:relative;display:flex;justify-content:space-between;margin-top:8px;'
      });
      FLOW.forEach(function (s, idx) {
        var done = curIdx >= idx && !refunded;
        var active = curIdx === idx && !refunded;
        var col = refunded ? FLOW_COLOR.refunded : (done ? FLOW_COLOR[picked ? 'picked' : s] : '#cbd5e1');
        var node = UI.el('div', {
          style: 'display:flex;flex-direction:column;align-items:center;text-align:center;flex:1;'
        });
        node.appendChild(UI.el('div', {
          style: 'width:18px;height:18px;border-radius:50%;background:' + col +
            ';border:3px solid #fff;box-shadow:0 0 0 2px ' + col + ';' +
            (active ? 'transform:scale(1.2);' : '')
        }));
        node.appendChild(UI.el('div', {
          style: 'font-size:11px;margin-top:4px;color:' + (done || active ? '#111;' : '#999;') +
            (active ? 'font-weight:700;' : '')
        }, FLOW_LABEL[s]));
        nodes.appendChild(node);
      });
      card.appendChild(nodes);

      // 状态流转按钮
      if (order.status !== 'refunded') {
        var canGo = OrderSvc.STATUS_FLOW[order.status] || [];
        var nexts = canGo.filter(function (s) { return s !== 'refunded'; });
        if (nexts.length) {
          var flowBox = UI.el('div', {
            style: 'display:flex;gap:6px;margin-top:14px;justify-content:flex-end;flex-wrap:wrap;'
          });
          nexts.forEach(function (ns) {
            flowBox.appendChild(UI.el('button', {
              class: 'btn btn-primary btn-sm',
              onclick: function () {
                UI.confirm('确认流转状态为: ' + (FLOW_LABEL[ns] || ns) + ' ?').then(function (yes) {
                  if (!yes) return;
                  try {
                    OrderSvc.setStatus(order.id, ns);
                    UI.toast('状态已更新为 ' + (FLOW_LABEL[ns] || ns), 'success');
                    render();
                  } catch (err) {
                    UI.toast('流转失败: ' + (err && err.message || err), 'danger');
                  }
                });
              }
            }, '→ ' + (FLOW_LABEL[ns] || ns)));
          });
          card.appendChild(flowBox);
        }
      }
      return card;
    }

    // 基本信息
    function renderInfoCard() {
      var card = UI.el('div', { class: 'card', style: 'padding:12px;' });
      card.appendChild(UI.el('div', { style: 'font-weight:700;margin-bottom:8px;border-bottom:1px solid #eee;padding-bottom:6px;' },
        '基本信息'));
      var grid = UI.el('div', {
        style: 'display:grid;grid-template-columns:repeat(2, minmax(0,1fr));gap:8px 16px;font-size:13px;'
      });
      var rows = [];
      // 门店
      var store = null;
      try { store = order.storeId ? adapter().get('stores', order.storeId) : null; } catch (e) { /* ignore */ }
      rows.push(['门店', store ? (store.name + (store.code ? '（' + store.code + '）' : '')) : (order.storeId || '-')]);
      // 客户
      var cus = null;
      try { cus = order.customerId ? adapter().get('customers', order.customerId) : null; } catch (e) { /* ignore */ }
      rows.push(['客户', cus ? (cus.name + (cus.phone ? ' · ' + cus.phone : '') +
        (cus.gender ? ' · ' + cus.gender : '')) : '散客']);
      rows.push(['验光师', order.optometrist || '-']);
      rows.push(['前台/开单', order.receptionist || '-']);
      rows.push(['开单时间', fmtDate(order.createdAt)]);
      rows.push(['更新时间', fmtDate(order.updatedAt)]);
      rows.forEach(function (r) {
        grid.appendChild(UI.el('div', {
          style: 'display:flex;gap:6px;'
        }, [
          UI.el('span', { style: 'color:#666;min-width:72px;flex-shrink:0;' }, r[0] + ':'),
          UI.el('span', { style: 'color:#111;' }, r[1])
        ]));
      });
      card.appendChild(grid);
      return card;
    }

    // 明细
    function renderItemsCard() {
      var card = UI.el('div', { class: 'card', style: 'padding:12px;' });
      card.appendChild(UI.el('div', {
        style: 'font-weight:700;margin-bottom:8px;border-bottom:1px solid #eee;padding-bottom:6px;'
      }, '商品明细 (' + ((order.items || []).length) + ' 项)'));

      if (!order.items || !order.items.length) {
        card.appendChild(UI.el('div', { style: 'padding:16px;text-align:center;color:#999;' }, '无明细'));
        return card;
      }
      var tbl = UI.el('table', { style: 'width:100%;border-collapse:collapse;font-size:13px;' });
      tbl.appendChild(UI.el('thead', null, UI.el('tr', null, [
        UI.el('th', { style: thS() }, '#'),
        UI.el('th', { style: thS() }, '类型'),
        UI.el('th', { style: thS() }, '商品 / 度数'),
        UI.el('th', { style: thSR() }, '成本'),
        UI.el('th', { style: thSR() }, '单价'),
        UI.el('th', { style: thSR() }, '数量'),
        UI.el('th', { style: thSR() }, '优惠'),
        UI.el('th', { style: thSR() }, '小计')
      ])));
      function thS() { return 'padding:6px 4px;text-align:left;border-bottom:1px solid #e5e7eb;background:#f9fafb;'; }
      function thSR() { return thS() + 'text-align:right;'; }
      var tb = UI.el('tbody');
      (order.items || []).forEach(function (it, i) {
        var tr = UI.el('tr', { style: 'border-bottom:1px dashed #eee;' });
        var eyeHtml = '';
        if (it.leftEye || it.rightEye) {
          var L = it.leftEye || {}; var R = it.rightEye || {};
          eyeHtml = '<div style="font-size:11px;color:#666;margin-top:2px;">' +
            '左眼: S' + (L.S != null ? L.S : '-') +
            (L.C ? ' C' + L.C : '') + (L.AX ? ' AX' + L.AX : '') +
            (L.ADD ? ' ADD' + L.ADD : '') +
            ' ｜ 右眼: S' + (R.S != null ? R.S : '-') +
            (R.C ? ' C' + R.C : '') + (R.AX ? ' AX' + R.AX : '') +
            (R.ADD ? ' ADD' + R.ADD : '') + '</div>';
        }
        tr.appendChild(UI.el('td', { style: 'padding:6px 4px;' }, (i + 1)));
        tr.appendChild(UI.el('td', { style: 'padding:6px 4px;' },
          UI.el('span', { class: 'badge' }, (it.type ? (
            { frame: '镜架', lens: '镜片', contact: '隐形', solution: '护理液', accessory: '配件', service: '服务' }[it.type] || it.type
          ) : (it.category || '-')))));
        tr.appendChild(UI.el('td', { style: 'padding:6px 4px;' }, [
          UI.el('div', null, it.name || it.sku || it.skuId || ''),
          UI.el('div', { style: 'font-size:11px;color:#888;' }, it.sku || ''),
          UI.el('div', { html: eyeHtml })
        ]));
        tr.appendChild(UI.el('td', { style: 'padding:6px 4px;text-align:right;color:#666;' }, money(it.unitCost)));
        tr.appendChild(UI.el('td', { style: 'padding:6px 4px;text-align:right;' }, money(it.price)));
        tr.appendChild(UI.el('td', { style: 'padding:6px 4px;text-align:right;' }, (it.qty || 1)));
        tr.appendChild(UI.el('td', { style: 'padding:6px 4px;text-align:right;color:#c00;' },
          it.discount ? '-' + money(it.discount) : '-'));
        tr.appendChild(UI.el('td', { style: 'padding:6px 4px;text-align:right;font-weight:600;' }, money(it.lineTotal)));
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);
      card.appendChild(tbl);
      return card;
    }

    // 支付 + 合计
    function renderPayAndTotalCard() {
      var totals = OrderSvc.computeTotals(order.id);
      var wrap = UI.el('div', { style: 'display:grid;grid-template-columns:1fr;gap:12px;' });

      // 支付
      var pCard = UI.el('div', { class: 'card', style: 'padding:12px;' });
      pCard.appendChild(UI.el('div', {
        style: 'font-weight:700;margin-bottom:8px;border-bottom:1px solid #eee;padding-bottom:6px;'
      }, '支付明细'));
      if (!order.payments || !order.payments.length) {
        pCard.appendChild(UI.el('div', { style: 'color:#999;padding:8px;' }, '尚未支付'));
      } else {
        var pt = UI.el('table', { style: 'width:100%;border-collapse:collapse;font-size:13px;' });
        pt.appendChild(UI.el('thead', null, UI.el('tr', null, [
          UI.el('th', { style: thS() }, '#'),
          UI.el('th', { style: thS() }, '方式'),
          UI.el('th', { style: thS() }, '流水/备注'),
          UI.el('th', { style: thSR() }, '金额')
        ])));
        function thS() { return 'padding:5px 3px;text-align:left;border-bottom:1px solid #eee;background:#f9fafb;'; }
        function thSR() { return thS() + 'text-align:right;'; }
        var ptb = UI.el('tbody');
        order.payments.forEach(function (p, i) {
          var tr = UI.el('tr', { style: 'border-bottom:1px dashed #eee;' });
          tr.appendChild(UI.el('td', { style: 'padding:5px 3px;' }, (i + 1)));
          tr.appendChild(UI.el('td', { style: 'padding:5px 3px;' },
            OrderSvc.PAYMENT_LABEL[p.method] || p.method || '-'));
          tr.appendChild(UI.el('td', { style: 'padding:5px 3px;font-size:12px;color:#666;' },
            p.ref || '-'));
          tr.appendChild(UI.el('td', { style: 'padding:5px 3px;text-align:right;font-weight:600;' },
            money(p.amount)));
          ptb.appendChild(tr);
        });
        var sumTr = UI.el('tr');
        sumTr.appendChild(UI.el('td', { attrs: { colspan: '3' },
          style: 'padding:6px 3px;text-align:right;font-weight:700;' }, '支付合计:'));
        sumTr.appendChild(UI.el('td', { style: 'padding:6px 3px;text-align:right;font-weight:700;color:#10b981;' },
          money(totals.payedSum)));
        ptb.appendChild(sumTr);
        pt.appendChild(ptb);
        pCard.appendChild(pt);
      }
      wrap.appendChild(pCard);

      // 合计卡片
      var tCard = UI.el('div', { class: 'card', style: 'padding:14px;' });
      tCard.appendChild(UI.el('div', {
        style: 'font-weight:700;margin-bottom:8px;border-bottom:1px solid #eee;padding-bottom:6px;'
      }, '合计'));
      function line(k, v, extraStyle) {
        return UI.el('div', Object.assign({
          style: 'display:flex;justify-content:space-between;padding:4px 0;'
        }, extraStyle ? {} : {}), [
          UI.el('span', extraStyle ? Object.assign({}, extraStyle) : {}),
          UI.el('span', extraStyle ? Object.assign({}, extraStyle) : {})
        ]);
      }
      tCard.appendChild(line('商品小计', money(totals.subTotal)));
      if (totals.discountTotal) {
        tCard.appendChild(UI.el('div', {
          style: 'display:flex;justify-content:space-between;padding:4px 0;color:#c00;'
        }, [UI.el('span', null, '优惠合计'), UI.el('span', null, '-' + money(totals.discountTotal))]));
      }
      tCard.appendChild(UI.el('div', {
        style: 'display:flex;justify-content:space-between;padding:6px 0 10px 0;margin:6px 0;' +
          'border-top:1px dashed #ddd;border-bottom:1px dashed #ddd;'
      }, [
        UI.el('span', { style: 'font-weight:700;font-size:14px;' }, '应付总额'),
        UI.el('span', { style: 'font-weight:700;font-size:18px;color:#c00;' }, money(totals.total))
      ]));
      tCard.appendChild(line('定金 (首笔支付)', money(totals.deposit)));
      tCard.appendChild(line('已支付合计', money(totals.payedSum)));
      tCard.appendChild(UI.el('div', {
        style: 'display:flex;justify-content:space-between;padding:6px 0;' +
          'color:' + (totals.rest > 0 ? '#c60;' : '#10b981;') + ';'
      }, [
        UI.el('span', { style: 'font-weight:600;' },
          totals.rest > 0 ? '待付尾款' : (order.status === 'picked' ? '已结清（已取件）' : '已结清')),
        UI.el('span', { style: 'font-weight:700;' }, money(totals.rest))
      ]));
      tCard.appendChild(UI.el('div', {
        style: 'display:flex;justify-content:space-between;padding:4px 0;font-size:12px;color:#666;'
      }, [
        UI.el('span', null, '毛利 (估算)'),
        UI.el('span', null, money(totals.grossProfit))
      ]));
      wrap.appendChild(tCard);
      return wrap;
    }

    // 主
    root.appendChild(body);
    render();

    if (container) {
      container.innerHTML = '';
      container.appendChild(root);
    }
    return root;
  };

})(typeof window !== 'undefined' ? window : this);

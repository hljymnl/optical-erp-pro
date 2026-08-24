/**
 * pages/customer-detail.js —— 客户详情页
 * 暴露 window.Pages.customerDetail(container, id)
 * 依赖顺序：ui.js → storage/adapter.js → services/auth.js → services/customer.js → pages/customer-detail.js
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
  function formatDateTime(ts) {
    if (ts == null) return '-';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return String(ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
      ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function formatMoney(n) {
    if (n == null || isNaN(n)) return '¥0';
    return '¥' + Number(n).toFixed(2).replace(/\.00$/, '');
  }

  function emptyInline(title, sub, icon) {
    return UI.el('div', { class: 'empty', style: { padding: '1.5rem 1rem' } }, [
      UI.el('div', { class: 'empty-icon', style: { fontSize: '1.8rem' } }, icon || '📄'),
      UI.el('div', { class: 'empty-title' }, title || '暂无数据'),
      sub ? UI.el('div', { class: 'empty-sub' }, sub) : null
    ]);
  }

  function customerDetail(container, id) {
    container = container || global.document.getElementById('view');
    if (!container) return;
    container.innerHTML = '';

    if (!id) {
      container.appendChild(pageTitle('客户详情', '缺少客户 id'));
      container.appendChild(UI.el('div', { class: 'card' }, [
        emptyInline('缺少客户 id 参数', '请从客户列表进入', '⚠️')
      ]));
      return;
    }

    var c = null;
    try {
      c = Customer.get(id);
    } catch (e) {
      UI.toast('读取客户失败：' + (e.message || e), 'danger');
    }

    if (!c) {
      container.appendChild(pageTitle('客户不存在', 'id=' + id));
      container.appendChild(UI.el('div', { class: 'card' }, [
        emptyInline('客户档案未找到或已删除', '可能已被移入回收站', '⚠️'),
        UI.el('button', {
          class: 'btn btn-primary', style: { marginTop: '0.5rem' },
          onclick: function () { if (global.location) global.location.hash = '#/customer/customers'; }
        }, '返回列表')
      ]));
      return;
    }

    container.appendChild(pageTitle(c.name, '客户档案详情 · 手机 ' + (c.phone || '-')));

    // ===== 快捷按钮行 =====
    var optometryBtn = UI.el('button', {
      class: 'btn btn-primary',
      style: { padding: '0.5rem 0.8rem', minHeight: 'auto', fontSize: '0.9rem' },
      onclick: function () {
        UI.toast('为「' + c.name + '」新增验光（占位）', 'warning');
        if (global.location) global.location.hash = '#/optometry/form';
      }
    }, '🔬 新增验光');
    var orderBtn = UI.el('button', {
      class: 'btn btn-primary',
      style: { padding: '0.5rem 0.8rem', minHeight: 'auto', fontSize: '0.9rem' },
      onclick: function () {
        UI.toast('为「' + c.name + '」快速开单（占位）', 'warning');
        if (global.location) global.location.hash = '#/order/form';
      }
    }, '📋 快速开单');
    var editBtn = UI.el('button', {
      class: 'btn btn-ghost',
      style: { padding: '0.5rem 0.8rem', minHeight: 'auto', fontSize: '0.9rem' },
      onclick: function () {
        if (global.location) global.location.hash = '#/customer/form/' + encodeURIComponent(c.id);
      }
    }, '✏️ 编辑');
    var backBtn = UI.el('button', {
      class: 'btn btn-ghost',
      style: { padding: '0.5rem 0.8rem', minHeight: 'auto', fontSize: '0.9rem' },
      onclick: function () {
        if (global.location) global.location.hash = '#/customer/customers';
      }
    }, '← 返回');

    var quickRow = UI.el('div', { class: 'card', style: { padding: '0.8rem' } }, [
      UI.el('div', { style: { display: 'flex', gap: '0.5rem', flexWrap: 'wrap' } }, [
        optometryBtn, orderBtn, editBtn, backBtn
      ])
    ]);
    container.appendChild(quickRow);

    // ===== 基本信息卡 =====
    var ageStr = c.age != null ? (c.age + '岁') : '未填';
    var genderAge = (c.gender || '未填') + ' · ' + ageStr;

    var tagsRow = UI.el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.4rem' } });
    if (Array.isArray(c.tags) && c.tags.length > 0) {
      for (var t = 0; t < c.tags.length; t++) {
        tagsRow.appendChild(UI.el('span', {
          style: 'display:inline-block;padding:0.15rem 0.55rem;border-radius:999px;font-size:0.75rem;background:var(--primary-soft);color:var(--primary);'
        }, c.tags[t]));
      }
    } else {
      tagsRow.appendChild(UI.el('span', { style: 'font-size:0.8rem;color:var(--text-3);' }, '暂无标签'));
    }

    function infoRow(label, value) {
      return UI.el('div', { style: { display: 'flex', padding: '0.5rem 0', borderBottom: '1px dashed var(--border)' } }, [
        UI.el('div', { style: { width: '80px', flexShrink: 0, color: 'var(--text-3)', fontSize: '0.85rem' } }, label),
        UI.el('div', { style: { flex: 1, color: 'var(--text-1)', fontSize: '0.9rem' } }, value || '-')
      ]);
    }

    var baseInfoCard = UI.el('div', { class: 'card' }, [
      UI.el('div', { class: 'card-title' }, '基本信息'),
      UI.el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '0.6rem' } }, [
        UI.el('div', { style: 'width:56px;height:56px;border-radius:50%;background:var(--primary-soft);color:var(--primary);display:inline-flex;align-items:center;justify-content:center;font-size:1.4rem;font-weight:700;' }, (c.name || '?').charAt(0)),
        UI.el('div', null, [
          UI.el('div', { style: { fontSize: '1.1rem', fontWeight: '600' } }, c.name +
            UI.el('span', { style: 'font-size:0.75rem;color:var(--text-3);margin-left:0.5rem;font-weight:400;' }, ' ' + genderAge)),
          UI.el('div', { style: { color: 'var(--text-2)', fontSize: '0.85rem', marginTop: '0.15rem' } }, '📱 ' + (c.phone || '-') +
            (c.source ? (' · 来源：' + c.source) : ''))
        ])
      ]),
      tagsRow,
      UI.el('div', { style: { marginTop: '0.6rem' } }, [
        infoRow('身份证', c.idCard || '-'),
        infoRow('生日', c.birthday || '-'),
        infoRow('初诊日期', c.firstVisitAt || '-'),
        infoRow('归属门店', c.storeId || '-'),
        infoRow('最近到店', formatDate(c.lastVisitAt)),
        infoRow('累计消费', formatMoney(c.totalSpent)),
        UI.el('div', { style: { display: 'flex', padding: '0.5rem 0' } }, [
          UI.el('div', { style: { width: '80px', flexShrink: 0, color: 'var(--text-3)', fontSize: '0.85rem' } }, '备注'),
          UI.el('div', { style: { flex: 1, color: 'var(--text-1)', fontSize: '0.9rem', whiteSpace: 'pre-wrap' } }, c.remark || '无')
        ])
      ])
    ]);
    container.appendChild(baseInfoCard);

    // ===== 会员储值积分卡（占位，Task9 完善） =====
    var memberCard = UI.el('div', { class: 'card' }, [
      UI.el('div', { class: 'card-title' }, '会员储值与积分'),
      UI.el('div', { class: 'stat-grid', style: { marginBottom: 0 } }, [
        UI.el('div', { class: 'stat-card is-primary' }, [
          UI.el('div', { class: 'stat-value' }, formatMoney(0)),
          UI.el('div', { class: 'stat-label' }, '储值余额（占位）')
        ]),
        UI.el('div', { class: 'stat-card is-success' }, [
          UI.el('div', { class: 'stat-value' }, '0'),
          UI.el('div', { class: 'stat-label' }, '可用积分（占位）')
        ]),
        UI.el('div', { class: 'stat-card is-warning' }, [
          UI.el('div', { class: 'stat-value' }, formatMoney(c.totalSpent)),
          UI.el('div', { class: 'stat-label' }, '历史累计消费')
        ]),
        UI.el('div', { class: 'stat-card is-danger' }, [
          UI.el('div', { class: 'stat-value' }, '普通会员'),
          UI.el('div', { class: 'stat-label' }, '会员等级（占位）')
        ])
      ]),
      UI.el('div', { class: 'form-tip', style: { marginTop: '0.6rem', textAlign: 'center' } },
        '储值余额、积分、会员等级将在 Task 9 会员储值中对接 recharge_txn / point_txn / member_level_rules 完善。')
    ]);
    container.appendChild(memberCard);

    // ===== 处方时间线 =====
    var presContainer = UI.el('div', null, []);
    var presList = c.recentPrescriptions || [];
    if (presList.length === 0) {
      presContainer.appendChild(emptyInline('暂无验光处方', '点击右上角「新增验光」录入', '🔬'));
    } else {
      for (var pi = 0; pi < presList.length; pi++) {
        var p = presList[pi];
        var od = p.od || {};
        var os = p.os || {};
        var odStr = '球:' + (od.sph || od.odS || '-') + ' 柱:' + (od.cyl || od.odC || '-') + (od.axis ? ' 轴:' + od.axis : '');
        var osStr = '球:' + (os.sph || os.osS || '-') + ' 柱:' + (os.cyl || os.osC || '-') + (os.axis ? ' 轴:' + os.axis : '');
        var pdStr = p.pd ? (' · 瞳距 ' + p.pd + 'mm') : '';
        var addStr = p.add ? (' · ADD ' + p.add) : '';
        var noteStr = (p.note || p.remark) ? (' · ' + (p.note || p.remark)) : '';

        var timeline = UI.el('div', { style: { display: 'flex', gap: '0.6rem', padding: '0.7rem 0', borderBottom: pi < presList.length - 1 ? '1px dashed var(--border)' : '0' } }, [
          UI.el('div', { style: { width: '8px', height: '8px', borderRadius: '50%', background: 'var(--primary)', marginTop: '0.45rem', flexShrink: 0 } }),
          UI.el('div', { style: { flex: 1, minWidth: 0 } }, [
            UI.el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } }, [
              UI.el('div', { style: { fontWeight: '500', fontSize: '0.9rem' } },
                'v' + (p.version || (pi + 1)) + (p.optometrist ? ' · 验光师 ' + p.optometrist : '')),
              UI.el('div', { style: { fontSize: '0.75rem', color: 'var(--text-3)' } }, formatDateTime(p.createdAt || p.date))
            ]),
            UI.el('div', { style: { marginTop: '0.3rem', fontSize: '0.82rem', color: 'var(--text-2)' } }, 'OD: ' + odStr),
            UI.el('div', { style: { marginTop: '0.1rem', fontSize: '0.82rem', color: 'var(--text-2)' } }, 'OS: ' + osStr + pdStr + addStr + noteStr)
          ])
        ]);
        presContainer.appendChild(timeline);
      }
    }
    container.appendChild(UI.el('div', { class: 'card' }, [
      UI.el('div', { class: 'section-title' }, ['🔬 验光处方（近 5 条）',
        UI.el('span', { style: 'font-weight:400;font-size:0.75rem;color:var(--text-3);' }, '共 ' + presList.length + ' 条')
      ]),
      presContainer
    ]));

    // ===== 订单时间线 =====
    var orderContainer = UI.el('div', null, []);
    var orderList = c.recentOrders || [];
    var statusColor = {
      '待付款': 'var(--warning)', '已付款': 'var(--primary)', '待取镜': 'var(--primary)',
      '已完成': 'var(--success)', '已取消': 'var(--text-3)'
    };
    if (orderList.length === 0) {
      orderContainer.appendChild(emptyInline('暂无订单记录', '点击右上角「快速开单」', '📋'));
    } else {
      for (var oi = 0; oi < orderList.length; oi++) {
        var o = orderList[oi];
        var sc = statusColor[o.status] || 'var(--text-2)';
        var itemSummary = '';
        if (Array.isArray(o.items) && o.items.length > 0) {
          itemSummary = o.items.slice(0, 3).map(function (it) {
            return (it.name || it.skuName || it.sku || '商品') + '×' + (it.qty || 1);
          }).join('、');
          if (o.items.length > 3) itemSummary += ' 等' + o.items.length + '项';
        }
        var timeline2 = UI.el('div', { style: { display: 'flex', gap: '0.6rem', padding: '0.7rem 0', borderBottom: oi < orderList.length - 1 ? '1px dashed var(--border)' : '0' } }, [
          UI.el('div', { style: { width: '8px', height: '8px', borderRadius: '50%', background: 'var(--success)', marginTop: '0.45rem', flexShrink: 0 } }),
          UI.el('div', { style: { flex: 1, minWidth: 0 } }, [
            UI.el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } }, [
              UI.el('div', { style: { fontWeight: '500', fontSize: '0.9rem' } },
                (o.id || '订单').slice(0, 12) + '…' +
                (o.receptionist ? ' · 前台 ' + o.receptionist : '')),
              UI.el('div', { style: { fontSize: '0.75rem', color: 'var(--text-3)' } }, formatDateTime(o.createdAt))
            ]),
            UI.el('div', { style: { marginTop: '0.3rem', fontSize: '0.82rem', color: 'var(--text-2)' } },
              itemSummary || '无明细'),
            UI.el('div', { style: { marginTop: '0.3rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
              UI.el('span', { style: 'display:inline-block;padding:0.1rem 0.5rem;border-radius:6px;font-size:0.7rem;background:var(--bg-3);color:' + sc + ';' }, o.status || '未知'),
              UI.el('span', { style: { color: 'var(--primary)', fontWeight: '600', fontSize: '0.9rem' } },
                '已付 ' + formatMoney(o.paidAmount) + ' / 总计 ' + formatMoney(o.totalAmount))
            ])
          ])
        ]);
        orderContainer.appendChild(timeline2);
      }
    }
    container.appendChild(UI.el('div', { class: 'card' }, [
      UI.el('div', { class: 'section-title' }, ['📋 消费订单（近 5 条）',
        UI.el('span', { style: 'font-weight:400;font-size:0.75rem;color:var(--text-3);' }, '共 ' + orderList.length + ' 条')
      ]),
      orderContainer
    ]));

    // ===== 预约列表 =====
    var apptContainer = UI.el('div', null, []);
    var apptList = c.recentAppointments || [];
    var apptStatusColor = {
      '待确认': 'var(--warning)', '已确认': 'var(--primary)',
      '已完成': 'var(--success)', '已取消': 'var(--text-3)', '未到店': 'var(--danger)'
    };
    if (apptList.length === 0) {
      apptContainer.appendChild(emptyInline('暂无预约记录', '将在预约模块中显示客户的未来与历史预约', '📅'));
    } else {
      for (var ai = 0; ai < apptList.length; ai++) {
        var a = apptList[ai];
        var asc = apptStatusColor[a.status] || 'var(--text-2)';
        var row = UI.el('div', { style: { display: 'flex', padding: '0.7rem 0', borderBottom: ai < apptList.length - 1 ? '1px dashed var(--border)' : '0' } }, [
          UI.el('div', { style: { width: '40px', textAlign: 'center', marginRight: '0.6rem' } }, [
            UI.el('div', { style: { fontSize: '1.2rem' } }, '📅')
          ]),
          UI.el('div', { style: { flex: 1, minWidth: 0 } }, [
            UI.el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } }, [
              UI.el('div', { style: { fontWeight: '500', fontSize: '0.9rem' } },
                (a.type || '预约') + (a.optometrist ? ' · 验光师 ' + a.optometrist : '')),
              UI.el('span', { style: 'display:inline-block;padding:0.1rem 0.5rem;border-radius:6px;font-size:0.7rem;background:var(--bg-3);color:' + asc + ';' }, a.status || '未知')
            ]),
            UI.el('div', { style: { marginTop: '0.2rem', fontSize: '0.82rem', color: 'var(--text-2)' } },
              '📆 ' + (a.date || '-') + ' ' + (a.time || '-')),
            a.remark ? UI.el('div', { style: { marginTop: '0.2rem', fontSize: '0.78rem', color: 'var(--text-3)' } }, '备注: ' + a.remark) : null
          ])
        ]);
        apptContainer.appendChild(row);
      }
    }
    container.appendChild(UI.el('div', { class: 'card' }, [
      UI.el('div', { class: 'section-title' }, ['📅 预约记录（近 3 条）',
        UI.el('span', { style: 'font-weight:400;font-size:0.75rem;color:var(--text-3);' }, '共 ' + apptList.length + ' 条')
      ]),
      apptContainer
    ]));
  }

  if (!global.Pages) global.Pages = {};
  global.Pages.customerDetail = customerDetail;

})(typeof window !== 'undefined' ? window : this);

/**
 * pages/features.js —— 功能页聚合入口（按系统分类展示）
 * 暴露 window.Pages.features(container)
 * 依赖：ui.js, services/auth.js（可选 Roles.filterMenu）
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Auth = global.Auth;
  var Roles = global.Roles; // 可能未实现，需优雅降级

  // ========== 功能定义：7 大分类 ==========
  // 每项：{ group, groupIcon?, color?, items:[{key,icon,title,desc,route,roles?}] }
  var FEATURE_DEFS = [
    {
      group: '销售开单', groupIcon: '🧾', color: '#1677ff',
      items: [
        { key: 'order_new',    icon: '➕', title: '新增订单',   desc: '开单、选品、收银一体化', route: '#/order/form' },
        { key: 'order_list',   icon: '📋', title: '订单列表',   desc: '按状态/时间/客户查询',    route: '#/order/list' },
        { key: 'order_draft',  icon: '📝', title: '草稿订单',   desc: '未完成的订单继续编辑',    route: '#/order/list' },
        { key: 'order_refund', icon: '↩️', title: '退款退换',   desc: '历史订单退换货跟进',      route: '#/order/list' }
      ]
    },
    {
      group: '验光视光', groupIcon: '🔬', color: '#722ed1',
      items: [
        { key: 'rx_new',    icon: '✍️', title: '新开验光',   desc: '录入球/柱/轴/瞳距数据',    route: '#/optometry/form', roles: ['boss', 'optometrist'] },
        { key: 'rx_list',   icon: '📋', title: '验光记录',   desc: '历史验光单查询与对比',     route: '#/optometry/list' },
        { key: 'rx_follow', icon: '👁️', title: '复查列表',   desc: '待复查客户跟进',           route: '#/optometry/list', roles: ['boss', 'optometrist', 'reception'] },
        { key: 'appointment_list', icon: '📅', title: '服务预约', desc: '验光/取镜/训练预约排期', route: '#/features' }
      ]
    },
    {
      group: '会员', groupIcon: '👥', color: '#52c41a',
      items: [
        { key: 'cus_new',   icon: '➕', title: '新增客户',   desc: '录入客户档案、标签来源',   route: '#/customer/form' },
        { key: 'cus_list',  icon: '👥', title: '客户列表',   desc: '条件搜索 / 编辑 / 跟进',   route: '#/customer/customers' },
        { key: 'cus_birth', icon: '🎂', title: '生日提醒',   desc: '本周/本月生日客户',        route: '#/customer/customers' },
        { key: 'mem_card',  icon: '💳', title: '储值与积分', desc: '会员储值、积分兑换',       route: '#/customer/customers', roles: ['boss', 'reception'] },
        { key: 'mem_level', icon: '⭐', title: '会员等级',   desc: '等级折扣与权益配置',       route: '#/customer/customers', roles: ['boss'] }
      ]
    },
    {
      group: '库存', groupIcon: '📦', color: '#fa8c16',
      items: [
        { key: 'inv_list',   icon: '📦', title: '库存列表',   desc: '镜架/镜片/护理/配件',      route: '#/inventory/list' },
        { key: 'inv_search', icon: '🔎', title: '库存查询',   desc: '按分类/品牌/库存筛选',     route: '#/inventory/list' },
        { key: 'inv_adjust', icon: '⚖️', title: '库存调整',   desc: '盘点/出入库/调拨',         route: '#/inventory/adjust', roles: ['boss', 'inventory'] },
        { key: 'inv_warn',   icon: '⚠️', title: '预警与临期', desc: '低于安全线或即将过期',     route: '#/inventory/list' }
      ]
    },
    {
      group: '采购', groupIcon: '🛒', color: '#eb2f96',
      items: [
        { key: 'po_list',  icon: '📋', title: '采购单列表', desc: '供应商订单与到货状态',     route: '#/purchase/list', roles: ['boss', 'inventory'] },
        { key: 'po_new',   icon: '📥', title: '新建采购',   desc: '向供应商下单进货',         route: '#/purchase/form', roles: ['boss', 'inventory'] },
        { key: 'sup_list', icon: '🏭', title: '供应商',     desc: '供应商档案与合作记录',     route: '#/features', roles: ['boss', 'inventory'] }
      ]
    },
    {
      group: '合规', groupIcon: '🛡️', color: '#f5222d',
      items: [
        { key: 'compliance_rp',  icon: '📑', title: '处方留存',   desc: '验光处方档案（GSP 要求）', route: '#/optometry/list', roles: ['boss', 'optometrist'] },
        { key: 'compliance_pd',  icon: '📇', title: '进货台账',   desc: '产品来源/批号/效期追溯',   route: '#/inventory/list', roles: ['boss', 'inventory'] },
        { key: 'compliance_ad',  icon: '🗑️', title: '不良反应',   desc: '不良事件上报与跟进记录',   route: '#/features', roles: ['boss'] },
        { key: 'compliance_rc',  icon: '♻️', title: '医疗器械回收', desc: '旧/过期镜片回收登记',    route: '#/features', roles: ['boss', 'inventory'] }
      ]
    },
    {
      group: '基础数据', groupIcon: '⚙️', color: '#13c2c2',
      items: [
        { key: 'base_sku',   icon: '🏷️', title: '商品 SKU',     desc: '镜架/镜片/护理/配件字典', route: '#/inventory/list' },
        { key: 'base_emp',   icon: '👔', title: '员工与角色',   desc: '账号/权限/排班管理',      route: '#/features', roles: ['boss'] },
        { key: 'base_store', icon: '🏪', title: '门店信息',     desc: '多门店配置',             route: '#/features', roles: ['boss'] },
        { key: 'base_price', icon: '💴', title: '价格策略',     desc: '统一零售价、会员价规则',  route: '#/features', roles: ['boss'] },
        { key: 'base_pt',    icon: '🎁', title: '积分/储值规则', desc: '消费积分、储值赠送',     route: '#/features', roles: ['boss'] }
      ]
    }
  ];

  // ========== 角色过滤 ==========
  function userRole() {
    if (Auth && typeof Auth.currentUser === 'function') {
      var u = Auth.currentUser();
      return u ? u.role : 'guest';
    }
    return 'guest';
  }

  function filterByRoles(item) {
    if (!item || !item.roles || item.roles.length === 0) return true;
    var r = userRole();
    // boss 可以看所有
    if (r === 'boss') return true;
    return item.roles.indexOf(r) >= 0;
  }

  function filterGroup(group) {
    var items = group.items || [];
    // 若存在全局 Roles.filterMenu，则优先调用
    if (Roles && typeof Roles.filterMenu === 'function') {
      try {
        var filtered = Roles.filterMenu(items, { group: group.group });
        if (Array.isArray(filtered)) return filtered;
      } catch (e) { /* ignore */ }
    }
    return items.filter(filterByRoles);
  }

  // ========== 渲染分类组 ==========
  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }

  function renderGroup(group) {
    var visibleItems = filterGroup(group);
    if (!visibleItems || visibleItems.length === 0) return null;

    var head = UI.el('div', { class: 'section-title' }, [
      UI.el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.4rem' } }, [
        UI.el('span', {
          style: [
            'display:inline-flex;align-items:center;justify-content:center;',
            'width:26px;height:26px;border-radius:8px;font-size:0.9rem;',
            'background:' + (group.color ? hexToRGBA(group.color, 0.12) : 'var(--primary-soft)') + ';',
            'color:' + (group.color || 'var(--primary)') + ';'
          ].join('')
        }, group.groupIcon || '🧩'),
        UI.el('span', { style: { fontWeight: '600' } }, group.group)
      ]),
      UI.el('span', { style: { fontSize: '0.75rem', color: 'var(--text-3)' } },
        visibleItems.length + ' 项')
    ]);

    var cards = visibleItems.map(function (it) {
      var cardColor = it.color || group.color || '#1677ff';
      return UI.el('a', {
        class: 'ft-card',
        href: it.route || '#/features',
        attrs: {
          'data-feature-key': it.key,
          'data-feature-group': group.group
        },
        style: [
          'display:flex;align-items:center;gap:0.7rem;',
          'padding:0.85rem 0.9rem;',
          'background:var(--bg-2);',
          'border:1px solid var(--border);',
          'border-radius:12px;',
          'transition:background .12s ease, transform .05s ease;',
          'text-decoration:none;color:inherit;'
        ].join('')
      }, [
        UI.el('div', {
          class: 'ft-icon',
          style: [
            'width:42px;height:42px;border-radius:12px;flex-shrink:0;',
            'display:inline-flex;align-items:center;justify-content:center;',
            'font-size:1.2rem;',
            'background:' + hexToRGBA(cardColor, 0.12) + ';',
            'color:' + cardColor + ';'
          ].join('')
        }, it.icon || '📄'),
        UI.el('div', { style: { flex: '1', minWidth: '0' } }, [
          UI.el('div', {
            style: { fontWeight: '600', color: 'var(--text-1)', fontSize: '0.95rem' }
          }, it.title),
          UI.el('div', {
            style: { fontSize: '0.78rem', color: 'var(--text-3)', marginTop: '2px' }
          }, it.desc || '')
        ]),
        UI.el('span', {
          class: 'menu-arrow',
          style: { color: 'var(--text-3)', fontSize: '1rem' }
        }, '›')
      ]);
    });

    var grid = UI.el('div', {
      class: 'ft-grid',
      style: [
        'display:grid;',
        'grid-template-columns:repeat(1, 1fr);',
        'gap:0.55rem;',
        'margin-bottom:0.9rem;'
      ].join('')
    }, cards);

    // 桌面端（>=768px）两列
    injectFeaturesCSS();

    return UI.el('div', { attrs: { 'data-group': group.group } }, [head, grid]);
  }

  function hexToRGBA(hex, alpha) {
    if (!hex || hex[0] !== '#') return hex || 'var(--primary-soft)';
    var h = hex.slice(1);
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    var r = parseInt(h.slice(0, 2), 16);
    var g = parseInt(h.slice(2, 4), 16);
    var b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + (alpha != null ? alpha : 1) + ')';
  }

  function injectFeaturesCSS() {
    if (document.getElementById('features-responsive-style')) return;
    var css = [
      '@media (min-width: 768px) {',
      '  .ft-grid { grid-template-columns:repeat(2, 1fr) !important; }',
      '}',
      '@media (min-width: 1200px) {',
      '  .ft-grid { grid-template-columns:repeat(3, 1fr) !important; }',
      '}',
      '.ft-card:active { background: var(--bg-3) !important; }',
      '.ft-card:hover { border-color: var(--primary); }'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'features-responsive-style';
    style.appendChild(document.createTextNode(css));
    (document.head || document.getElementsByTagName('head')[0]).appendChild(style);
  }

  // ========== 主入口：window.Pages.features(container) ==========
  function features(container) {
    injectFeaturesCSS();
    if (container) container.innerHTML = '';
    var root = container || UI.el('div', { class: 'app-view' });

    var headTitle = pageTitle('功能', '按系统模块分类的完整入口');

    // 提示当前角色已过滤
    var r = userRole();
    var roleTagMap = { boss: '老板', optometrist: '验光师', reception: '前台', clerk: '店员', inventory: '库管', guest: '访客' };
    var roleLabelText = roleTagMap[r] || r;
    var roleHint = UI.el('div', {
      class: 'card',
      style: { padding: '0.7rem 1rem', marginBottom: '0.7rem', background: 'var(--bg-2)' }
    }, [
      UI.el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-2)', fontSize: '0.85rem' } }, [
        UI.el('span', { style: { fontSize: '1rem' } }, '🛡️'),
        '当前角色：',
        UI.el('span', { style: { fontWeight: '600', color: 'var(--primary)' } }, roleLabelText),
        '，部分菜单已按权限自动过滤（老板可见全部）'
      ])
    ]);

    root.appendChild(headTitle);
    root.appendChild(roleHint);

    FEATURE_DEFS.forEach(function (g) {
      var node = renderGroup(g);
      if (node) root.appendChild(node);
    });

    return root;
  }

  // ========================================================
  // 对外暴露 & 调试
  // ========================================================
  if (!global.Pages) global.Pages = {};
  global.Pages.features = features;
  global.Pages.features._defs = FEATURE_DEFS;
  global.Pages.features._filter = filterGroup;
})(typeof window !== 'undefined' ? window : this);

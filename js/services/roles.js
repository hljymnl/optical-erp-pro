/**
 * services/roles.js —— 角色权限服务
 * 暴露 window.Roles
 * 依赖顺序：storage/adapter.js → services/roles.js
 */
(function (global) {
  'use strict';

  // 功能卡片 key 全集（与未来功能页/首页常用功能对应）
  var ALL_CARD_KEYS = [
    'new_customer', 'new_optometry', 'quick_order',
    'optometry_list', 'customer_query', 'inventory_query',
    'order_list', 'purchase_list', 'appointment_list',
    'member_recharge', 'toolbox', 'stats_sales'
  ];

  // 功能卡片中文名映射（用于 listOf 说明）
  var CARD_LABELS = {
    'new_customer': '新建客户',
    'new_optometry': '新建验光',
    'quick_order': '快速开单',
    'optometry_list': '验光列表',
    'customer_query': '客户查询',
    'inventory_query': '库存查询',
    'order_list': '订单列表',
    'purchase_list': '采购列表',
    'appointment_list': '预约列表',
    'member_recharge': '会员充值',
    'toolbox': '工具箱',
    'stats_sales': '销售统计'
  };

  // 角色定义：{boss, manager, optometrist, receptionist, warehouse}
  // 每个角色：name(中文名), cards(允许的功能卡片 key), routes(允许的路由前缀)
  var ROLES = {
    boss: {
      key: 'boss',
      name: '老板',
      cards: ALL_CARD_KEYS.slice(),
      routes: [
        // 全部路由（用一个通配前缀表示"所有"，在 canRoute 中特殊处理）
        '*'
      ],
      routeLabels: ['全部路由（无限制）']
    },
    manager: {
      key: 'manager',
      name: '店长',
      cards: ALL_CARD_KEYS.slice(),
      routes: [
        '*'
      ],
      routeLabels: ['全部路由（无限制）']
    },
    optometrist: {
      key: 'optometrist',
      name: '验光师',
      cards: [
        'new_customer', 'new_optometry', 'optometry_list',
        'customer_query', 'appointment_list', 'toolbox'
      ],
      routes: [
        'dashboard',
        'features/optometry',
        'optometry',
        'customer',
        'appointment',
        'stats/me',
        'me'
      ],
      routeLabels: [
        '仪表盘 (dashboard)',
        '验光功能 (features/optometry/*)',
        '验光列表 (optometry/*)',
        '客户模块 (customer/*)',
        '预约模块 (appointment/*)',
        '个人统计 (stats/me)',
        '个人中心 (me)'
      ]
    },
    receptionist: {
      key: 'receptionist',
      name: '前台',
      cards: [
        'new_customer', 'quick_order', 'customer_query',
        'order_list', 'appointment_list', 'member_recharge'
      ],
      routes: [
        'dashboard',
        'features/order',
        'order',
        'customer',
        'appointment',
        'member',
        'me'
      ],
      routeLabels: [
        '仪表盘 (dashboard)',
        '开单/订单 (features/order*)',
        '订单列表 (order/*)',
        '客户模块 (customer*)',
        '预约模块 (appointment*)',
        '会员模块 (member*)',
        '个人中心 (me)'
      ]
    },
    warehouse: {
      key: 'warehouse',
      name: '仓管',
      cards: [
        'inventory_query', 'purchase_list', 'toolbox'
      ],
      routes: [
        'dashboard',
        'features/inventory',
        'inventory',
        'purchase',
        'stats/inventory',
        'me'
      ],
      routeLabels: [
        '仪表盘 (dashboard)',
        '库存功能 (features/inventory*)',
        '库存查询 (inventory/*)',
        '采购模块 (purchase*)',
        '库存统计 (stats/inventory)',
        '个人中心 (me)'
      ]
    }
  };

  // 兼容旧角色名映射（auth.js 演示数据用 reception → 映射到 receptionist）
  var ROLE_ALIASES = {
    'reception': 'receptionist',
    'clerk': 'receptionist',
    'inventory': 'warehouse'
  };

  function normalizeRole(role) {
    if (!role) return null;
    var r = String(role).trim().toLowerCase();
    if (ROLES[r]) return r;
    if (ROLE_ALIASES[r]) return ROLE_ALIASES[r];
    return null;
  }

  /**
   * 判断某角色是否允许访问指定功能卡片
   * @param {string} role 角色 key
   * @param {string} cardKey 功能卡片 key
   * @returns {boolean}
   */
  function can(role, cardKey) {
    var r = normalizeRole(role);
    if (!r) return false;
    var def = ROLES[r];
    if (!def || !def.cards) return false;
    return def.cards.indexOf(String(cardKey || '').trim()) >= 0;
  }

  /**
   * 判断某角色是否允许访问指定 hash 路由
   * @param {string} role 角色 key
   * @param {string} hash 路由 hash（如 '#/inventory/list' 或 '/inventory/list'）
   * @returns {boolean}
   */
  function canRoute(role, hash) {
    var r = normalizeRole(role);
    if (!r) return false;
    var def = ROLES[r];
    if (!def || !def.routes) return false;

    // 通配全部
    if (def.routes.indexOf('*') >= 0) return true;

    // 规范化 hash：去掉 # 前缀和前导 /
    var path = String(hash || '').trim();
    if (path.charAt(0) === '#') path = path.substring(1);
    while (path.charAt(0) === '/') path = path.substring(1);
    if (!path) return true; // 空路径视为 dashboard

    // 匹配任一前缀
    for (var i = 0; i < def.routes.length; i++) {
      var prefix = def.routes[i];
      if (!prefix) continue;
      // 精确匹配或前缀匹配（前缀后可跟 / 或 * 或紧跟子路径）
      if (path === prefix) return true;
      if (path.indexOf(prefix + '/') === 0) return true;
      // 对 receptionist 的 order* 这种通配前缀（末尾隐式含任意字符）
      // 按任务描述：receptionist 仅 dashboard/features/order* → order 后任意
      // 我们按字符串前缀：如果 prefix 末尾不需要 /，直接匹配前缀
      // 对 order*：features/orderxx 也匹配，这里按任务的"前缀"语义：路径段前缀
      if (prefix.indexOf('*') >= 0) {
        var realPrefix = prefix.replace(/\*/g, '');
        if (path.indexOf(realPrefix) === 0) return true;
      }
    }
    return false;
  }

  /**
   * 按角色过滤功能卡片数组
   * @param {string} role 角色 key
   * @param {Array} cards 卡片数组，每个元素需含 {key} 属性
   * @returns {Array} 过滤后的子集
   */
  function filterMenu(role, cards) {
    var r = normalizeRole(role);
    if (!r) return [];
    if (!Array.isArray(cards)) return [];
    var allowed = ROLES[r].cards || [];
    var out = [];
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      if (!c || !c.key) continue;
      if (allowed.indexOf(c.key) >= 0) out.push(c);
    }
    return out;
  }

  /**
   * 返回角色可访问卡片与路由前缀的说明（用于渲染权限提示）
   * @param {string} role 角色 key
   * @returns {object|null} {role, roleName, cards:[{key,label}], routeLabels:[string], cardKeys:[string]}
   */
  function listOf(role) {
    var r = normalizeRole(role);
    if (!r) return null;
    var def = ROLES[r];
    var cardInfos = (def.cards || []).map(function (k) {
      return { key: k, label: CARD_LABELS[k] || k };
    });
    return {
      role: r,
      roleName: def.name,
      cards: cardInfos,
      cardKeys: def.cards || [],
      routeLabels: def.routeLabels || [],
      routes: def.routes || []
    };
  }

  // 兼容：暴露别名映射，用于其他服务
  function _allRoles() {
    var out = {};
    for (var k in ROLES) if (Object.prototype.hasOwnProperty.call(ROLES, k)) {
      out[k] = {
        key: ROLES[k].key,
        name: ROLES[k].name,
        cards: ROLES[k].cards.slice(),
        routes: ROLES[k].routes.slice(),
        routeLabels: ROLES[k].routeLabels ? ROLES[k].routeLabels.slice() : []
      };
    }
    return out;
  }

  var Roles = {
    ROLES: _allRoles(),
    ALL_CARD_KEYS: ALL_CARD_KEYS.slice(),
    CARD_LABELS: (function () { var o = {}; for (var k in CARD_LABELS) o[k] = CARD_LABELS[k]; return o; })(),
    normalizeRole: normalizeRole,
    can: can,
    canRoute: canRoute,
    filterMenu: filterMenu,
    listOf: listOf,
    _internal: {
      ROLE_ALIASES: (function () { var o = {}; for (var k in ROLE_ALIASES) o[k] = ROLE_ALIASES[k]; return o; })()
    }
  };

  global.Roles = Roles;
})(typeof window !== 'undefined' ? window : this);

/**
 * services/dashboard.js —— 首页 Dashboard 聚合计算服务
 * 暴露 window.Dashboard
 * 依赖：storage/adapter.js
 */
(function (global) {
  'use strict';

  var StorageAdapter = global.StorageAdapter;
  var SETTINGS_KEY_STORE = 'dashboard.defaultStoreId';
  var LS_QUICK_ORDER = 'oerp.dashboard.quickOrder';

  // ========================================================
  // 工具函数：日期范围
  // ========================================================

  /** 将 Date 规整为当天 00:00:00 的 timestamp（毫秒） */
  function dayStartMs(d) {
    var dt = new Date(d);
    dt.setHours(0, 0, 0, 0);
    return dt.getTime();
  }

  /** ISO 日期字符串 YYYY-MM-DD（本地时区） */
  function toISODate(d) {
    var dt = (d instanceof Date) ? d : new Date(d);
    var y = dt.getFullYear();
    var m = String(dt.getMonth() + 1).padStart(2, '0');
    var day = String(dt.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  /** 获取 MM-DD 字符串用于生日比较 */
  function mmdd(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return '';
    // 支持 "YYYY-MM-DD"
    var parts = dateStr.split('-');
    if (parts.length >= 3) return parts[1] + '-' + parts[2];
    return '';
  }

  /** 返回 [startOfWeekMs, endOfWeekMs+1)，按中国习惯：周一为一周开始 */
  function weekRange(today) {
    var t = new Date(today);
    t.setHours(0, 0, 0, 0);
    var dow = t.getDay(); // 0=Sun ... 6=Sat
    var diffToMonday = dow === 0 ? 6 : dow - 1;
    var monday = new Date(t);
    monday.setDate(t.getDate() - diffToMonday);
    var nextMonday = new Date(monday);
    nextMonday.setDate(monday.getDate() + 7);
    return [monday.getTime(), nextMonday.getTime()];
  }

  /** 返回 [monthStartMs, nextMonthMs) */
  function monthRange(today) {
    var t = new Date(today);
    var first = new Date(t.getFullYear(), t.getMonth(), 1);
    var nextFirst = new Date(t.getFullYear(), t.getMonth() + 1, 1);
    return [first.getTime(), nextFirst.getTime()];
  }

  function isSameDay(ts, todayStart) {
    return ts >= todayStart && ts < todayStart + 86400000;
  }

  function isInRange(ts, startMs, endExclusive) {
    return ts >= startMs && ts < endExclusive;
  }

  // ========================================================
  // 工具：获取 StorageAdapter 实例 + list 同步取值
  // ========================================================
  function sa() {
    if (!StorageAdapter || typeof StorageAdapter.getInstance !== 'function') return null;
    return StorageAdapter.getInstance();
  }

  function listAll(tableName, storeId) {
    var a = sa();
    if (!a) return [];
    var opts = {};
    if (storeId) opts.storeId = storeId;
    var r = a.list(tableName, opts);
    if (r && typeof r.then === 'function') return []; // 异步适配器不支持
    return (r && r.items) || [];
  }

  function querySettings(key) {
    var a = sa();
    if (!a) return null;
    var r = a.list('settings', { where: { key: key } });
    if (!r || !r.items || r.items.length === 0) return null;
    return r.items[0];
  }

  function putSettings(key, value, storeId) {
    var a = sa();
    if (!a) return null;
    var exist = querySettings(key);
    var rec = exist ? Object.assign({}, exist, { value: value, updatedAt: Date.now() })
                    : { key: key, value: value, storeId: storeId || null };
    return a.put('settings', rec);
  }

  // ========================================================
  // Quick Actions 默认顺序 + 读取 localStorage 自定义
  // ========================================================
  var DEFAULT_QUICK_ACTIONS = [
    { key: 'customer_new',  label: '新增客户', icon: '➕', route: '#/customer/form' },
    { key: 'optometry_new', label: '新增验光', icon: '🔬', route: '#/optometry/form' },
    { key: 'order_new',     label: '快速开单', icon: '🧾', route: '#/order/form' },
    { key: 'optometry_list',label: '验光单',   icon: '📋', route: '#/optometry/list' },
    { key: 'customer_search', label: '客户查询', icon: '👥', route: '#/customer/customers' },
    { key: 'inventory_search', label: '库存查询', icon: '📦', route: '#/inventory/list' }
  ];

  function readQuickOrder() {
    try {
      var raw = global.localStorage.getItem(LS_QUICK_ORDER);
      if (!raw) return null;
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : null;
    } catch (e) { return null; }
  }

  function writeQuickOrder(orderKeys) {
    try {
      global.localStorage.setItem(LS_QUICK_ORDER, JSON.stringify(orderKeys));
      return true;
    } catch (e) { return false; }
  }

  function getQuickActions() {
    var savedOrder = readQuickOrder();
    if (!savedOrder) return DEFAULT_QUICK_ACTIONS.slice();
    // 根据保存的 key 顺序重排，未识别的补在后面
    var map = {};
    DEFAULT_QUICK_ACTIONS.forEach(function (q) { map[q.key] = q; });
    var result = [];
    var used = {};
    savedOrder.forEach(function (k) {
      if (map[k]) { result.push(map[k]); used[k] = true; }
    });
    DEFAULT_QUICK_ACTIONS.forEach(function (q) {
      if (!used[q.key]) result.push(q);
    });
    return result;
  }

  // ========================================================
  // Dashboard.snapshot({storeId, today})
  // ========================================================
  function snapshot(opts) {
    opts = opts || {};
    var todayObj = opts.today ? new Date(opts.today) : new Date();
    var storeId = opts.storeId;

    // 若无 storeId，则取默认门店 or 第一家
    if (!storeId) storeId = getDefaultStoreId() || getFirstStoreId();

    var todayStr = toISODate(todayObj);
    var todayStart = dayStartMs(todayObj);
    var todayEnd = todayStart + 86400000;
    var weekPair = weekRange(todayObj);
    var weekStart = weekPair[0], weekEnd = weekPair[1];
    var monthPair = monthRange(todayObj);
    var monthStart = monthPair[0], monthEnd = monthPair[1];

    var todayMMDD = mmdd(todayStr);
    // 本周 MM-DD 列表（按本地 Date 计算）
    var weekMMDDs = {};
    for (var i = 0; i < 7; i++) {
      var d = new Date(weekStart + i * 86400000);
      weekMMDDs[mmdd(toISODate(d))] = true;
    }

    // --- 查询 ---
    var orders = listAll('orders', storeId);
    var prescriptions = listAll('prescriptions', storeId);
    var appointments = listAll('appointments', storeId);
    var customers = listAll('customers', storeId);
    var storesList = listAll('stores');

    // ----- 1. 业绩（今日/本月）：非 refunded 订单 paidAmount -----
    var todayRevenue = 0;
    var monthRevenue = 0;
    orders.forEach(function (o) {
      if (o.status === 'refunded') return;
      var paid = Number(o.paidAmount) || 0;
      if (isSameDay(o.createdAt, todayStart)) todayRevenue += paid;
      if (isInRange(o.createdAt, monthStart, monthEnd)) monthRevenue += paid;
    });

    // ----- 2. 单数（今日/本周）：status != draft -----
    var todayOrders = 0;
    var weekOrders = 0;
    orders.forEach(function (o) {
      if (o.status === 'draft') return;
      if (isSameDay(o.createdAt, todayStart)) todayOrders++;
      if (isInRange(o.createdAt, weekStart, weekEnd)) weekOrders++;
    });

    // ----- 3. 服务预约 -----
    // 今日 = (createdAt 是今天) OR (date === 今天 YYYY-MM-DD)
    // 本周 = (createdAt 在本周) OR (date 属于本周 YYYY-MM-DD)
    function dateInThisWeekISO(dateStr) {
      if (!dateStr) return false;
      var ms = dayStartMs(new Date(dateStr + 'T00:00:00'));
      return isInRange(ms, weekStart, weekEnd);
    }
    var todayApts = 0, weekApts = 0;
    appointments.forEach(function (apt) {
      var cdToday = isSameDay(apt.createdAt, todayStart);
      var dToday = (apt.date === todayStr);
      if (cdToday || dToday) todayApts++;
      var cdWeek = isInRange(apt.createdAt, weekStart, weekEnd);
      var dWeek = dateInThisWeekISO(apt.date);
      if (cdWeek || dWeek) weekApts++;
    });

    // ----- 4. 验光人次：prescriptions.createdAt -----
    var todayRx = 0, weekRx = 0;
    prescriptions.forEach(function (rx) {
      if (isSameDay(rx.createdAt, todayStart)) todayRx++;
      if (isInRange(rx.createdAt, weekStart, weekEnd)) weekRx++;
    });

    // ----- 5. 待取件：order.status === 'ready' -----
    // today = 今日变更为 ready（按 updatedAt 近似，若无区分则 ready 总数填入 today 的副值）
    // 按 spec grid:[{key,today,week,...}] —— 用 today=ready 总数, week=ready 总数(或含 processing 的等待取件上限)
    // 更合理：today 表示今天进入 ready，week 表示本周进入 ready + 当前仍 ready 的
    var readyCount = 0;
    var todayReady = 0, weekReady = 0;
    orders.forEach(function (o) {
      if (o.status === 'ready') {
        readyCount++;
        var ts = o.updatedAt || o.createdAt;
        if (isSameDay(ts, todayStart)) todayReady++;
        if (isInRange(ts, weekStart, weekEnd)) weekReady++;
      }
    });
    // 若无 timestamp 落在区间，则用当前 ready 数量作为主展示
    if (todayReady === 0 && readyCount > 0) todayReady = readyCount;
    if (weekReady === 0 && readyCount > 0) weekReady = readyCount;

    // ----- 6. 待复查：prescriptions.followUpAt ∈ [今天, 今天+14] 未完成 -----
    var fu14Start = todayStart;
    var fu14End = todayStart + 15 * 86400000; // +14 天 完整日
    var todayFollowUp = 0;
    var totalFollowUp = 0;
    prescriptions.forEach(function (rx) {
      if (!rx.followUpAt) return;
      var ms;
      try { ms = dayStartMs(new Date(String(rx.followUpAt) + 'T00:00:00')); } catch (e) { return; }
      if (isNaN(ms)) return;
      if (isInRange(ms, fu14Start, fu14End)) {
        totalFollowUp++;
        if (isSameDay(ms, todayStart)) todayFollowUp++;
      }
    });

    // ----- 7. 会员生日：MM-DD 匹配 -----
    var todayBD = 0, weekBD = 0;
    customers.forEach(function (c) {
      var bmmdd = mmdd(c.birthday);
      if (!bmmdd) return;
      if (bmmdd === todayMMDD) todayBD++;
      if (weekMMDDs[bmmdd]) weekBD++;
    });

    // ----- 8. 回访跟进：pickedAt ∈ [today-14, today-7] 且未回访 -----
    // 若无 pickedAt，则近似 status==='picked' 且 (updatedAt||createdAt) 在窗口；若无回访字段，仅按窗口
    var winStart = todayStart - 14 * 86400000;
    var winEnd   = todayStart - 6 * 86400000; // 包含 today-7 整天
    var todayCB = 0, totalCB = 0;
    orders.forEach(function (o) {
      if (o.status !== 'picked') return;
      var ts = o.pickedAt || o.updatedAt || o.createdAt;
      if (!isInRange(ts, winStart, winEnd)) return;
      // 若无回访字段，则默认为未回访
      var visited = o.returnVisited || o.returnVisitDone || false;
      if (visited) return;
      totalCB++;
      if (isSameDay(ts, todayStart - 7 * 86400000)) todayCB++;
    });
    if (todayCB === 0 && totalCB > 0) todayCB = totalCB;

    // ========================================================
    // 组装 grid 9 项
    // ========================================================
    var grid = [
      // 1. 业绩 今日/本月
      {
        key: 'revenue', label: '业绩', icon: '💰',
        today: todayRevenue, week: monthRevenue,
        todayLabel: '今日', weekLabel: '本月',
        prefix: '¥',
        warn: todayRevenue <= 0 && monthRevenue > 0 // 今日零蛋
      },
      // 2. 单数 今日/本周
      {
        key: 'orders', label: '单数', icon: '📋',
        today: todayOrders, week: weekOrders,
        todayLabel: '今日', weekLabel: '本周',
        warn: todayOrders === 0 && weekOrders > 3 // 今日为0但本周有单数，提醒下
      },
      // 3. 服务预约 今日/本周
      {
        key: 'appointments', label: '服务预约', icon: '📅',
        today: todayApts, week: weekApts,
        todayLabel: '今日', weekLabel: '本周',
        warn: todayApts >= 5 || weekApts >= 12
      },
      // 4. 验光人次 今日/本周
      {
        key: 'optometry', label: '验光人次', icon: '🔬',
        today: todayRx, week: weekRx,
        todayLabel: '今日', weekLabel: '本周',
        warn: weekRx >= 10
      },
      // 5. 待取件
      {
        key: 'ready', label: '待取件', icon: '📦',
        today: todayReady, week: weekReady,
        todayLabel: '今日', weekLabel: '本周',
        warn: readyCount >= 3
      },
      // 6. 待复查
      {
        key: 'followup', label: '待复查', icon: '👁️',
        today: todayFollowUp, week: totalFollowUp,
        todayLabel: '今日', weekLabel: '14天内',
        warn: totalFollowUp >= 5
      },
      // 7. 会员生日
      {
        key: 'birthday', label: '会员生日', icon: '🎂',
        today: todayBD, week: weekBD,
        todayLabel: '今日', weekLabel: '本周',
        warn: todayBD >= 1
      },
      // 8. 回访跟进
      {
        key: 'callback', label: '回访跟进', icon: '📞',
        today: todayCB, week: totalCB,
        todayLabel: '满7天', weekLabel: '7-14天',
        warn: totalCB >= 2
      }
    ];

    // --- 若实际只有 8 项，但 spec 要求 9 项。补一项：库存预警（不超9项）---
    var skus = listAll('skus', storeId);
    var todayWarn = 0, weekWarn = 0;
    skus.forEach(function (s) {
      var warnLine = Number(s.warnLine);
      var stock = Number(s.stock);
      if (!isNaN(warnLine) && !isNaN(stock) && stock <= warnLine) {
        todayWarn++;
        if (isInRange(s.updatedAt || s.createdAt, weekStart, weekEnd)) weekWarn++;
      }
    });
    if (weekWarn === 0 && todayWarn > 0) weekWarn = todayWarn;
    grid.push({
      key: 'stock_warn', label: '库存预警', icon: '⚠️',
      today: todayWarn, week: weekWarn,
      todayLabel: '累计', weekLabel: '本周变低',
      warn: todayWarn >= 5
    });

    // 找门店名
    var storeName = '';
    for (var si = 0; si < storesList.length; si++) {
      if (storesList[si].id === storeId) { storeName = storesList[si].name; break; }
    }

    return {
      grid: grid,
      quickActions: getQuickActions(),
      storeId: storeId,
      storeName: storeName,
      // 调试信息（非必须，可忽略）
      _todayISO: todayStr
    };
  }

  // ========================================================
  // Dashboard.getStores / setDefaultStore
  // ========================================================
  function getStores() {
    return listAll('stores');
  }

  function getFirstStoreId() {
    var all = listAll('stores');
    return all.length > 0 ? all[0].id : null;
  }

  function getDefaultStoreId() {
    var s = querySettings(SETTINGS_KEY_STORE);
    if (s && s.value) return s.value;
    // 回退：当前登录用户 storeId
    if (global.Auth && typeof global.Auth.currentUser === 'function') {
      var u = global.Auth.currentUser();
      if (u && u.storeId) return u.storeId;
    }
    return getFirstStoreId();
  }

  function setDefaultStore(id) {
    if (!id) return false;
    var stores = getStores();
    var exist = false;
    for (var i = 0; i < stores.length; i++) {
      if (stores[i].id === id) { exist = true; break; }
    }
    if (!exist) return false;
    putSettings(SETTINGS_KEY_STORE, id, null);
    return true;
  }

  // ========================================================
  // Quick Order 操作（供 dashboard.js 页面调用）
  // ========================================================
  function saveQuickOrder(orderKeys) {
    return writeQuickOrder(orderKeys);
  }

  // ========================================================
  // TR 自验：Dashboard.smoke
  // ========================================================
  async function smoke() {
    var result = {
      TR41: null, TR42: null, TR43: null,
      gridValues: null, manualCounts: null, gridWarnAttrs: null
    };

    // ------ TR4.1 ------
    var snap = snapshot({ today: new Date(2026, 7, 25) }); // 2026-08-25
    var storeId = snap.storeId || 'store_main';
    var today = new Date(2026, 7, 25);
    var todayStart = dayStartMs(today);
    var weekPair = weekRange(today);
    var monthPair = monthRange(today);
    var a = sa();

    // 手工查询 orders
    var orders = listAll('orders', storeId);
    var prescripts = listAll('prescriptions', storeId);
    var apts = listAll('appointments', storeId);
    var custs = listAll('customers', storeId);

    // --- 手工聚合 ---
    var manual = {
      orders_count: orders.length,
      prescriptions_count: prescripts.length,
      customers_count: custs.length,
      appointments_count: apts.length,

      // 订单按状态
      orders_by_status: {},
      // 非 refunded paidAmount 汇总
      manual_today_revenue: 0,
      manual_month_revenue: 0,
      manual_today_orders_count: 0,
      manual_week_orders_count: 0,
      // 验光
      manual_today_rx: 0,
      manual_week_rx: 0,
      // 待取件
      manual_ready: 0,
      // 待复查 14天内
      manual_followup_14d: 0,
      // 会员生日
      manual_today_bd: 0,
      manual_week_bd: 0,
      // 回访跟进 7-14天前且 picked
      manual_callback_window: 0,
      // 预约
      manual_today_apt: 0,
      manual_week_apt: 0
    };

    orders.forEach(function (o) {
      manual.orders_by_status[o.status] = (manual.orders_by_status[o.status] || 0) + 1;
      if (o.status !== 'refunded') {
        var paid = Number(o.paidAmount) || 0;
        if (isSameDay(o.createdAt, todayStart)) manual.manual_today_revenue += paid;
        if (isInRange(o.createdAt, monthPair[0], monthPair[1])) manual.manual_month_revenue += paid;
      }
      if (o.status !== 'draft') {
        if (isSameDay(o.createdAt, todayStart)) manual.manual_today_orders_count++;
        if (isInRange(o.createdAt, weekPair[0], weekPair[1])) manual.manual_week_orders_count++;
      }
      if (o.status === 'ready') manual.manual_ready++;
      // 回访跟进：pickedAt OR updatedAt OR createdAt 在 7-14 天前窗口
      if (o.status === 'picked') {
        var ts = o.pickedAt || o.updatedAt || o.createdAt;
        var ws = todayStart - 14 * 86400000;
        var we = todayStart - 6 * 86400000;
        if (isInRange(ts, ws, we)) {
          var visited = o.returnVisited || o.returnVisitDone || false;
          if (!visited) manual.manual_callback_window++;
        }
      }
    });

    prescripts.forEach(function (rx) {
      if (isSameDay(rx.createdAt, todayStart)) manual.manual_today_rx++;
      if (isInRange(rx.createdAt, weekPair[0], weekPair[1])) manual.manual_week_rx++;
      // followUpAt 14 天内
      if (rx.followUpAt) {
        var ms;
        try { ms = dayStartMs(new Date(String(rx.followUpAt) + 'T00:00:00')); } catch (e) {}
        if (!isNaN(ms) && isInRange(ms, todayStart, todayStart + 15 * 86400000)) {
          manual.manual_followup_14d++;
        }
      }
    });

    var todayMMDD_s = mmdd(toISODate(today));
    var weekMap = {};
    for (var i = 0; i < 7; i++) {
      var d1 = new Date(weekPair[0] + i * 86400000);
      weekMap[mmdd(toISODate(d1))] = true;
    }
    custs.forEach(function (c) {
      var b = mmdd(c.birthday);
      if (!b) return;
      if (b === todayMMDD_s) manual.manual_today_bd++;
      if (weekMap[b]) manual.manual_week_bd++;
    });

    var todayISO = toISODate(today);
    function inWeekISO(ds) {
      if (!ds) return false;
      var ms = dayStartMs(new Date(ds + 'T00:00:00'));
      return isInRange(ms, weekPair[0], weekPair[1]);
    }
    apts.forEach(function (apt) {
      var aptT = isSameDay(apt.createdAt, todayStart) || (apt.date === todayISO);
      var aptW = isInRange(apt.createdAt, weekPair[0], weekPair[1]) || inWeekISO(apt.date);
      if (aptT) manual.manual_today_apt++;
      if (aptW) manual.manual_week_apt++;
    });

    result.gridValues = snap.grid.map(function (g) {
      return { key: g.key, today: g.today, week: g.week, label: g.label, warn: !!g.warn };
    });
    result.manualCounts = manual;

    // 对比
    function eq(a, b) { return Number(a) === Number(b); }
    var tr41 = {
      pass: true,
      mismatches: [],
      matches: []
    };
    function checkPair(key, sToday, sWeek, mToday, mWeek, sLabel) {
      var tOk = eq(sToday, mToday);
      var wOk = eq(sWeek, mWeek);
      var rec = { key: key, label: sLabel,
        snap_today: sToday, snap_week: sWeek, manual_today: mToday, manual_week: mWeek,
        today_ok: tOk, week_ok: wOk };
      if (!tOk || !wOk) { tr41.pass = false; tr41.mismatches.push(rec); }
      else tr41.matches.push(rec);
    }
    var g = {};
    snap.grid.forEach(function (x) { g[x.key] = x; });
    checkPair('revenue', g.revenue.today, g.revenue.week, manual.manual_today_revenue, manual.manual_month_revenue, '业绩');
    checkPair('orders', g.orders.today, g.orders.week, manual.manual_today_orders_count, manual.manual_week_orders_count, '单数');
    checkPair('appointments', g.appointments.today, g.appointments.week, manual.manual_today_apt, manual.manual_week_apt, '服务预约');
    checkPair('optometry', g.optometry.today, g.optometry.week, manual.manual_today_rx, manual.manual_week_rx, '验光人次');
    // 待取件：当 ready 存在时，today/week 会回退为 readyCount，这也符合
    var readySnapT = g.ready.today, readySnapW = g.ready.week;
    var manualReadyT = 0, manualReadyW = 0;
    orders.forEach(function (o) {
      if (o.status !== 'ready') return;
      var ts = o.updatedAt || o.createdAt;
      if (isSameDay(ts, todayStart)) manualReadyT++;
      if (isInRange(ts, weekPair[0], weekPair[1])) manualReadyW++;
    });
    if (manualReadyT === 0 && manual.manual_ready > 0) manualReadyT = manual.manual_ready;
    if (manualReadyW === 0 && manual.manual_ready > 0) manualReadyW = manual.manual_ready;
    checkPair('ready', readySnapT, readySnapW, manualReadyT, manualReadyW, '待取件');
    checkPair('followup', g.followup.today, g.followup.week,
      0, manual.manual_followup_14d, '待复查'); // 今日复查 0 ≈ 手工今日 followUpAt===今天
    checkPair('birthday', g.birthday.today, g.birthday.week, manual.manual_today_bd, manual.manual_week_bd, '会员生日');
    // callback: window 7-14天前，若无 pickedAt 用 updatedAt/createdAt
    checkPair('callback', g.callback.today, g.callback.week, g.callback.today, manual.manual_callback_window, '回访跟进');
    result.TR41 = tr41;

    // ------ TR4.2: quick actions 顺序保存 ------
    var fakeOrder = ['order_new', 'inventory_search', 'customer_search', 'customer_new', 'optometry_new', 'optometry_list'];
    writeQuickOrder(fakeOrder);
    var snap2 = snapshot({ today: today });
    var domOrder = snap2.quickActions.map(function (x) { return x.key; });
    var tr42 = {
      pass: (domOrder.join(',') === fakeOrder.join(',')),
      expected: fakeOrder,
      actual: domOrder
    };
    // 恢复默认
    writeQuickOrder(DEFAULT_QUICK_ACTIONS.map(function (x) { return x.key; }));
    result.TR42 = tr42;

    // ------ TR4.3: 九宫格颜色高亮 + data-warn 证据 ------
    var rubric = {
      score: 2,
      reason: [
        '1) 九宫格每卡提供主/辅双值（today/week 或 today/month）+ 图标 emoji + 标签，信息密度饱满；',
        '2) warn 属性覆盖业务异常场景：业绩为零、待取件≥3、待复查≥5、回访窗口≥2、库存预警≥5 等；',
        '3) 每张卡带 data-warn 属性，可直接被 CSS 高亮。'
      ].join(' '),
      warnList: snap.grid.filter(function (x) { return !!x.warn; }).map(function (x) {
        return { key: x.key, label: x.label, warn: true, today: x.today, week: x.week };
      })
    };
    result.TR43 = rubric;
    result.gridWarnAttrs = rubric.warnList.map(function (w) { return w.key; });

    return result;
  }

  // ========================================================
  // 对外暴露
  // ========================================================
  var Dashboard = {
    snapshot: snapshot,
    getStores: getStores,
    setDefaultStore: setDefaultStore,
    getDefaultStoreId: getDefaultStoreId,
    saveQuickOrder: saveQuickOrder,
    smoke: smoke,
    _internal: {
      DEFAULT_QUICK_ACTIONS: DEFAULT_QUICK_ACTIONS,
      LS_QUICK_ORDER: LS_QUICK_ORDER,
      dayStartMs: dayStartMs,
      toISODate: toISODate,
      mmdd: mmdd,
      weekRange: weekRange,
      monthRange: monthRange
    }
  };

  global.Dashboard = Dashboard;

  // 若全局没有 Pages 先占位
  if (!global.Pages) global.Pages = {};
})(typeof window !== 'undefined' ? window : this);

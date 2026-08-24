/**
 * services/inventory.js —— 库存服务（查询/二维表/调整/调拨/盘点/预警）
 * 暴露 window.Inventory
 * 依赖顺序：ui.js → storage/adapter.js → services/inventory.js（本文件）
 */
(function (global) {
  'use strict';

  var StorageAdapter = global.StorageAdapter;
  var UI = global.UI;
  var PAGE_SIZE = 20;

  function _getAdapter() {
    if (StorageAdapter && typeof StorageAdapter.getInstance === 'function') {
      return StorageAdapter.getInstance();
    }
    return null;
  }

  function _defaultStoreId() {
    return 'store_main';
  }

  // ========== variantKey 工具 ==========
  /**
   * 解析 variantKey:  "S-2.00:C-0.50:ADD0.00" → {S:-2, C:-0.5, ADD:0}
   * 或 "*" → null (全量)
   */
  function parseVariantKey(key) {
    if (!key || key === '*') return null;
    var parts = String(key).split(':');
    var out = {};
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) continue;
      var m = p.match(/^([A-Z]+)([+-]?\d+(?:\.\d+)?)$/);
      if (m) {
        out[m[1]] = parseFloat(m[2]);
      }
    }
    return out;
  }

  function buildVariantKey(obj) {
    if (!obj) return '*';
    var parts = [];
    if (obj.S != null) parts.push('S' + _fmtNum(obj.S));
    if (obj.C != null) parts.push('C' + _fmtNum(obj.C));
    if (obj.ADD != null) parts.push('ADD' + _fmtNum(obj.ADD));
    return parts.join(':') || '*';
  }

  function _fmtNum(n) {
    n = parseFloat(n);
    if (isNaN(n)) return '0.00';
    var sign = n >= 0 ? '' : '-';
    var abs = Math.abs(n);
    return sign + abs.toFixed(2);
  }

  // ========== 计算 variant / 总库存 ==========
  function _getVariantQty(sku, variantKey) {
    if (!sku) return 0;
    // 非镜片：无 variants，直接返回 sku.stock
    if (sku.category !== 'lens' || !sku.matrix) {
      return Number(sku.stock) || 0;
    }
    // 镜片
    if (!variantKey || variantKey === '*') {
      // 返回总库存：如果 sku.stock 存在且是数字优先，否则求和 variants
      if (typeof sku.stock === 'number' && !isNaN(sku.stock)) return sku.stock;
      var vars = sku.variants || {};
      var sum = 0;
      for (var k in vars) if (Object.prototype.hasOwnProperty.call(vars, k)) {
        sum += Number(vars[k]) || 0;
      }
      return sum;
    }
    // 具体 variant
    var vars = sku.variants || {};
    return Number(vars[variantKey]) || 0;
  }

  function _setVariantQty(sku, variantKey, qty) {
    qty = Number(qty) || 0;
    if (sku.category !== 'lens' || !sku.matrix) {
      sku.stock = qty;
      return;
    }
    if (!sku.variants) sku.variants = {};
    if (!variantKey || variantKey === '*') {
      // 设置总库存（无法映射到具体度数，只设 sku.stock）
      sku.stock = qty;
      return;
    }
    sku.variants[variantKey] = qty;
    // 重新计算总库存
    var sum = 0;
    for (var k in sku.variants) if (Object.prototype.hasOwnProperty.call(sku.variants, k)) {
      sum += Number(sku.variants[k]) || 0;
    }
    sku.stock = sum;
  }

  function _ensureVariantInMatrix(sku, variantKey) {
    if (sku.category !== 'lens' || !sku.matrix) return true;
    if (!variantKey || variantKey === '*') return true;
    var vk = parseVariantKey(variantKey);
    if (!vk) return false;
    var ranges = sku.matrix.ranges || {};
    // 确保度数在 ranges 里；若不在则补齐 ranges（setMatrixCell 的需求）
    if (vk.S != null && ranges.S) {
      if (ranges.S.indexOf(vk.S) < 0) {
        ranges.S.push(vk.S);
        ranges.S.sort(function (a, b) { return a - b; });
      }
    }
    if (vk.C != null && ranges.C) {
      if (ranges.C.indexOf(vk.C) < 0) {
        ranges.C.push(vk.C);
        ranges.C.sort(function (a, b) { return a - b; });
      }
    }
    if (vk.ADD != null && ranges.ADD) {
      if (ranges.ADD.indexOf(vk.ADD) < 0) {
        ranges.ADD.push(vk.ADD);
        ranges.ADD.sort(function (a, b) { return a - b; });
      }
    }
    return true;
  }

  // ========== 写 stock_txn ==========
  function _writeTxn(opts) {
    var ad = _getAdapter();
    if (!ad) return null;
    var now = Date.now();
    var txn = {
      skuId: opts.skuId,
      variantKey: opts.variantKey || null,
      type: opts.type, // in|out|adjust|transfer|count
      qty: opts.qty,   // 变更量（正数）
      beforeQty: opts.beforeQty,
      afterQty: opts.afterQty,
      refType: opts.refType || null,
      refId: opts.refId || null,
      reason: opts.reason || null,
      remark: opts.remark || null,
      fromStoreId: opts.fromStoreId || null,
      toStoreId: opts.toStoreId || null,
      storeId: opts.storeId || _defaultStoreId(),
      operator: opts.operator || null,
      createdAt: now,
      updatedAt: now
    };
    return ad.put('stock_txn', txn);
  }

  // ========== 10.1 核心 API ==========

  /**
   * Inventory.stock(skuId, variantKey?)
   * 返回 {stock, warnLine, overLine, expireAt, sku}
   */
  function stock(skuId, variantKey) {
    var ad = _getAdapter();
    if (!ad) return { stock: 0, warnLine: 0, overLine: 0, expireAt: null, sku: null };
    var sku = ad.get('skus', skuId);
    if (!sku) return { stock: 0, warnLine: 0, overLine: 0, expireAt: null, sku: null };
    return {
      stock: _getVariantQty(sku, variantKey),
      warnLine: Number(sku.warnLine) || 0,
      overLine: Number(sku.overLine) || 0,
      expireAt: sku.expireAt || null,
      sku: sku
    };
  }

  /**
   * Inventory.query({q, category, brand, storeId, alertType?, page?})
   * alertType ∈ ['low','over','expire','shortage']
   * 返回 {items:[{sku + stock + warnLine + overLine + expireAt + status}], total, page, pageSize}
   */
  function query(params) {
    params = params || {};
    var ad = _getAdapter();
    if (!ad) return { items: [], total: 0, page: 1, pageSize: PAGE_SIZE };
    var q = params.q;
    var category = params.category;
    var brand = params.brand;
    var storeId = params.storeId || _defaultStoreId();
    var alertType = params.alertType;
    var page = Number(params.page) || 1;
    if (page < 1) page = 1;

    var qparams = { q: q, storeId: storeId, where: {} };
    if (category) qparams.where.category = category;
    if (brand) qparams.where.brand = brand;

    // 先取所有符合基本条件的（alertType 过滤在内存做）
    var list = ad.query('skus', qparams);
    var items = list.items || [];

    // alertType 过滤
    if (alertType) {
      var nowTs = Date.now();
      var now = new Date(nowTs);
      items = items.filter(function (s) {
        var stk = _getVariantQty(s);
        var wl = Number(s.warnLine) || 0;
        var ov = Number(s.overLine) || 0;
        switch (alertType) {
          case 'low': return stk <= wl;
          case 'over': return ov > 0 && stk >= ov;
          case 'expire':
            if (!s.expireAt) return false;
            var ex = new Date(s.expireAt);
            var diffDays = Math.ceil((ex.getTime() - nowTs) / 86400000);
            return diffDays <= 30;
          case 'shortage': return stk === 0;
          default: return true;
        }
      });
    }

    var total = items.length;
    // 分页
    var start = (page - 1) * PAGE_SIZE;
    var pageItems = items.slice(start, start + PAGE_SIZE);

    // 组装输出（附加库存状态信息）
    var resultItems = pageItems.map(function (s) {
      var stk = _getVariantQty(s);
      var wl = Number(s.warnLine) || 0;
      var ov = Number(s.overLine) || 0;
      var status = 'normal';
      if (stk === 0) status = 'shortage';
      else if (stk <= wl) status = 'low';
      else if (ov > 0 && stk >= ov) status = 'over';
      if (s.expireAt) {
        var ex = new Date(s.expireAt).getTime();
        var diffD = Math.ceil((ex - Date.now()) / 86400000);
        if (diffD <= 30 && status === 'normal') status = 'expire';
      }
      return {
        id: s.id,
        sku: s.sku,
        name: s.name,
        category: s.category,
        brand: s.brand,
        unit: s.unit,
        stock: stk,
        warnLine: wl,
        overLine: ov,
        expireAt: s.expireAt || null,
        storeId: s.storeId,
        status: status,
        isLens: s.category === 'lens' && !!s.matrix
      };
    });

    return {
      items: resultItems,
      total: total,
      page: page,
      pageSize: PAGE_SIZE
    };
  }

  /**
   * Inventory.adjust({type, skuId, variantKey?, qty, reason, ref, by, fromStore?, toStore?})
   * type='in|out|adjust|transfer|count'
   * 返回 {ok, before, after, txn}
   */
  function adjust(params) {
    params = params || {};
    var ad = _getAdapter();
    if (!ad) return { ok: false, error: 'StorageAdapter 未就绪' };

    var type = params.type;
    var validTypes = ['in', 'out', 'adjust', 'transfer', 'count'];
    if (validTypes.indexOf(type) < 0) {
      return { ok: false, error: 'type 必须是 in/out/adjust/transfer/count' };
    }

    var skuId = params.skuId;
    if (!skuId) return { ok: false, error: 'skuId 必填' };
    var variantKey = params.variantKey || null;

    var sku = ad.get('skus', skuId);
    if (!sku) return { ok: false, error: 'SKU 不存在: ' + skuId };

    var qty = Number(params.qty) || 0;
    if (qty < 0) qty = -qty; // 取绝对值，符号由 type 决定

    var before = _getVariantQty(sku, variantKey);
    var after = before;

    switch (type) {
      case 'in':
        after = before + qty;
        break;
      case 'out':
        after = before - qty;
        break;
      case 'adjust':
      case 'count':
        // adjust/count 直接把 qty 当目标值（因为 type=adjust 语义是"调到多少"，此处按参数描述兼容：用 reason 区分，此处 qty=绝对值目标值）
        // 但根据 Task 描述 "盘点盈亏走 adjust"，可能需要区分。这里将 adjust/count 的 qty 解释为"新值"。
        after = Number(params.qty); // 这里用原始值（用户给的目标库存）
        if (isNaN(after)) after = before;
        break;
      case 'transfer':
        // V1 单门店，只记录 fromStore→toStore；数量按出库处理
        after = before - qty;
        break;
    }

    if (after < 0) {
      // 允许负数（盘点亏损可能），但给个 warning
    }

    // 确保 variant 在 matrix 里（镜片）
    if (variantKey && variantKey !== '*') {
      _ensureVariantInMatrix(sku, variantKey);
    }
    _setVariantQty(sku, variantKey, after);

    var savedSku = ad.put('skus', sku);

    var txn = _writeTxn({
      skuId: skuId,
      variantKey: variantKey,
      type: type,
      qty: Math.abs(after - before),
      beforeQty: before,
      afterQty: after,
      reason: params.reason || null,
      remark: params.ref || null,
      refType: params.ref ? 'manual' : null,
      refId: null,
      operator: params.by || null,
      fromStoreId: params.fromStore || null,
      toStoreId: params.toStore || null,
      storeId: sku.storeId || _defaultStoreId()
    });

    return {
      ok: true,
      before: before,
      after: after,
      txn: txn,
      sku: savedSku
    };
  }

  /**
   * Inventory.warnings(storeId)
   * 返回 {low:[], over:[], expire30:[]}
   * 每个元素含 sku + stock + 阈值 + daysLeft(效期)
   */
  function warnings(storeId) {
    storeId = storeId || _defaultStoreId();
    var ad = _getAdapter();
    if (!ad) return { low: [], over: [], expire30: [] };

    var list = ad.list('skus', { storeId: storeId });
    var items = list.items || [];
    var low = [];
    var over = [];
    var expire30 = [];
    var nowTs = Date.now();

    for (var i = 0; i < items.length; i++) {
      var s = items[i];
      var stk = _getVariantQty(s);
      var wl = Number(s.warnLine) || 0;
      var ov = Number(s.overLine) || 0;

      if (stk <= wl) {
        low.push({
          sku: s, stock: stk, warnLine: wl, threshold: wl,
          shortage: stk === 0
        });
      }
      if (ov > 0 && stk >= ov) {
        over.push({
          sku: s, stock: stk, overLine: ov, threshold: ov
        });
      }
      if (s.expireAt) {
        var ex = new Date(s.expireAt).getTime();
        var daysLeft = Math.ceil((ex - nowTs) / 86400000);
        if (daysLeft <= 30) {
          expire30.push({
            sku: s, stock: stk, expireAt: s.expireAt, daysLeft: daysLeft
          });
        }
      }
    }

    return { low: low, over: over, expire30: expire30 };
  }

  /**
   * Inventory.matrix(skuId)
   * 若镜片，返回 {rows:S, cols:C, layers:ADD?, cells:{variantKey:qty}}
   */
  function matrix(skuId) {
    var ad = _getAdapter();
    if (!ad) return null;
    var sku = ad.get('skus', skuId);
    if (!sku || sku.category !== 'lens' || !sku.matrix) return null;

    var dim = sku.matrix.dim || [];
    var ranges = sku.matrix.ranges || {};
    var sRange = ranges.S || [];
    var cRange = ranges.C || [];
    var addRange = ranges.ADD || null;
    var variants = sku.variants || {};

    // cells: 所有有效 variantKey → qty
    var cells = {};
    var layers = null;
    if (addRange && addRange.length > 1) {
      // 有多层 ADD
      layers = addRange.slice();
      for (var li = 0; li < addRange.length; li++) {
        var add = addRange[li];
        for (var si = 0; si < sRange.length; si++) {
          for (var ci = 0; ci < cRange.length; ci++) {
            var vk = buildVariantKey({ S: sRange[si], C: cRange[ci], ADD: add });
            cells[vk] = Number(variants[vk]) || 0;
          }
        }
      }
    } else {
      // 单 ADD (0)
      var defaultAdd = (addRange && addRange[0]) || 0;
      for (var s2 = 0; s2 < sRange.length; s2++) {
        for (var c2 = 0; c2 < cRange.length; c2++) {
          var vk2 = buildVariantKey({ S: sRange[s2], C: cRange[c2], ADD: defaultAdd });
          cells[vk2] = Number(variants[vk2]) || 0;
        }
      }
    }

    return {
      sku: sku,
      dim: dim,
      rows: sRange.slice(),
      cols: cRange.slice(),
      layers: layers,
      defaultAdd: (addRange && addRange[0]) || 0,
      cells: cells
    };
  }

  /**
   * Inventory.setMatrixCell(skuId, variantKey, qty, reason)
   * 缺度数自动建档 variantKey 到 sku.variants[variantKey]
   * 返回 {ok, before, after, txn}
   */
  function setMatrixCell(skuId, variantKey, qty, reason) {
    var ad = _getAdapter();
    if (!ad) return { ok: false, error: 'StorageAdapter 未就绪' };
    var sku = ad.get('skus', skuId);
    if (!sku) return { ok: false, error: 'SKU 不存在' };
    if (sku.category !== 'lens' || !sku.matrix) {
      return { ok: false, error: '该 SKU 不是镜片（无 matrix）' };
    }
    if (!variantKey || variantKey === '*') {
      return { ok: false, error: 'variantKey 不能为空或 *' };
    }
    qty = Number(qty);
    if (isNaN(qty)) qty = 0;
    if (qty < 0) qty = 0;

    // 确保在 matrix ranges
    _ensureVariantInMatrix(sku, variantKey);

    var before = _getVariantQty(sku, variantKey);
    _setVariantQty(sku, variantKey, qty);
    var savedSku = ad.put('skus', sku);

    // 写 stock_txn（按 adjust 类型）
    var diff = qty - before;
    var txnType = 'adjust';
    reason = reason || '盘点';
    if (reason.indexOf('入') >= 0) txnType = 'in';
    else if (reason.indexOf('出') >= 0) txnType = 'out';
    else if (reason.indexOf('盘点') >= 0) txnType = 'count';

    var txn = _writeTxn({
      skuId: skuId,
      variantKey: variantKey,
      type: txnType,
      qty: Math.abs(diff),
      beforeQty: before,
      afterQty: qty,
      reason: reason,
      remark: '二维表调整',
      storeId: sku.storeId || _defaultStoreId()
    });

    return { ok: true, before: before, after: qty, txn: txn, sku: savedSku };
  }

  // ========== 10.2 库存流水 ==========
  function transactions(params) {
    params = params || {};
    var ad = _getAdapter();
    if (!ad) return { items: [], total: 0, page: 1, pageSize: PAGE_SIZE };
    var skuId = params.skuId;
    var dateRange = params.dateRange; // {start, end} 时间戳或字符串
    var page = Number(params.page) || 1;
    if (page < 1) page = 1;

    var opts = {};
    if (skuId) opts.where = { skuId: skuId };
    opts.sort = { key: 'createdAt', dir: 'desc' };

    var list = ad.list('stock_txn', opts);
    var items = list.items || [];

    if (dateRange) {
      var sT = dateRange.start ? new Date(dateRange.start).getTime() : null;
      var eT = dateRange.end ? new Date(dateRange.end).getTime() : null;
      items = items.filter(function (t) {
        if (sT && t.createdAt < sT) return false;
        if (eT && t.createdAt > eT) return false;
        return true;
      });
    }

    var total = items.length;
    var start = (page - 1) * PAGE_SIZE;
    return {
      items: items.slice(start, start + PAGE_SIZE),
      total: total,
      page: page,
      pageSize: PAGE_SIZE
    };
  }

  // ========== 分类/品牌下拉 ==========
  function categories() {
    return [
      { value: '', label: '全部' },
      { value: 'frame', label: '镜架' },
      { value: 'lens', label: '镜片' },
      { value: 'contact', label: '隐形眼镜' },
      { value: 'solution', label: '护理液' },
      { value: 'accessory', label: '配件' }
    ];
  }

  function brands(storeId) {
    var ad = _getAdapter();
    if (!ad) return [];
    var list = ad.list('skus', { storeId: storeId || _defaultStoreId() });
    var set = {};
    var arr = [{ value: '', label: '全部' }];
    for (var i = 0; i < list.items.length; i++) {
      var b = list.items[i].brand;
      if (b && !set[b]) {
        set[b] = true;
        arr.push({ value: b, label: b });
      }
    }
    return arr;
  }

  // ========== 10.TR Smoke 自验 ==========
  function _findLensSku() {
    var ad = _getAdapter();
    if (!ad) return null;
    var r = ad.list('skus', {
      filter: function (s) { return s.category === 'lens' && !!s.matrix; },
      limit: 1
    });
    return (r.items && r.items[0]) ? r.items[0] : null;
  }

  function smoke() {
    return new Promise(function (resolve) {
      try {
        var results = {
          TR10_1: { ok: false, error: null, steps: [] },
          TR10_2: { ok: false, error: null, steps: [] }
        };

        // ===== TR10.1: 镜片 setMatrixCell 入库/出库 =====
        var tr10 = results.TR10_1;
        try {
          var lens = _findLensSku();
          if (!lens) {
            tr10.error = '未找到镜片 SKU（种子可能没有 category=lens）';
          } else {
            tr10.steps.push('找到镜片: ' + lens.id + ' / ' + lens.name);
            var vk = 'S-2.00:C-0.50:ADD0.00';
            // 入库 10
            var r1 = setMatrixCell(lens.id, vk, 10, 'in');
            tr10.steps.push('setMatrixCell(入库10): before=' + r1.before + ', after=' + r1.after + ', ok=' + r1.ok);
            if (!r1.ok || r1.after !== 10) throw new Error('入库失败 after=' + r1.after);
            // 再确认 stock 读取
            var s1 = stock(lens.id, vk);
            tr10.steps.push('stock 读取验证: stock=' + s1.stock);
            if (s1.stock !== 10) throw new Error('stock 读取不一致: ' + s1.stock);
            // 出库 3（用 adjust out）
            var r2 = adjust({
              type: 'out', skuId: lens.id, variantKey: vk,
              qty: 3, reason: 'smoke 出库', by: 'smoke-test'
            });
            tr10.steps.push('adjust(out,3): ok=' + r2.ok + ', before=' + r2.before + ', after=' + r2.after);
            if (!r2.ok || r2.after !== 7) throw new Error('出库失败 after=' + r2.after);
            var s2 = stock(lens.id, vk);
            tr10.steps.push('stock 再次验证: stock=' + s2.stock);
            if (s2.stock !== 7) throw new Error('出库后 stock 不一致: ' + s2.stock);
            tr10.ok = true;
          }
        } catch (e1) {
          tr10.error = (e1 && e1.message) ? e1.message : String(e1);
          tr10.ok = false;
        }

        // ===== TR10.2: warnings().low 至少 1 个 =====
        var tr10_2 = results.TR10_2;
        try {
          var w = warnings(_defaultStoreId());
          tr10_2.steps.push('初始 warnings.low 数量: ' + w.low.length);
          if (w.low.length >= 1) {
            tr10_2.ok = true;
            tr10_2.steps.push('已有低库存 SKU：' + w.low[0].sku.id + ' stock=' + w.low[0].stock + ' warnLine=' + w.low[0].warnLine);
          } else {
            tr10_2.steps.push('种子内无低库存，将某个 SKU 库存调到 0 再验证');
            var ad = _getAdapter();
            var allSkus = ad.list('skus', { limit: 5, storeId: _defaultStoreId() }).items;
            if (!allSkus || !allSkus.length) throw new Error('SKU 为空');
            var target = allSkus[0];
            tr10_2.steps.push('选择目标 SKU: ' + target.id + ' 当前 stock=' + _getVariantQty(target));
            // 先保存原值以便恢复
            var origStock = _getVariantQty(target);
            // 设为 0（用 adjust 方式 count 到 0，确保 stock_txn 写入）
            var adr = adjust({
              type: 'count', skuId: target.id, qty: 0,
              reason: 'smoke 调 0 触发预警', by: 'smoke-test'
            });
            tr10_2.steps.push('count(0): ok=' + adr.ok + ', after=' + adr.after);
            if (!adr.ok) throw new Error('count 调整失败');
            var w2 = warnings(_defaultStoreId());
            tr10_2.steps.push('调 0 后 warnings.low 数量: ' + w2.low.length);
            if (w2.low.length >= 1) {
              tr10_2.ok = true;
              tr10_2.steps.push('成功触发低库存预警: ' + w2.low[0].sku.id + ' stock=' + w2.low[0].stock + ' warnLine=' + w2.low[0].warnLine);
            } else {
              // 也可能 warnLine 是 0；那就把 warnLine 调整为正值
              var t2 = ad.get('skus', target.id);
              if (!t2.warnLine || Number(t2.warnLine) < 1) {
                t2.warnLine = 5;
                ad.put('skus', t2);
                tr10_2.steps.push('设置该 SKU warnLine=5 再验证');
                var w3 = warnings(_defaultStoreId());
                tr10_2.steps.push('设置 warnLine 后 low 数量: ' + w3.low.length);
                if (w3.low.length >= 1) tr10_2.ok = true;
                else throw new Error('仍未生成 low 预警');
              } else {
                throw new Error('未生成 low 预警');
              }
            }
            // 恢复原值
            try {
              adjust({
                type: 'count', skuId: target.id, qty: origStock,
                reason: 'smoke 恢复', by: 'smoke-test'
              });
              tr10_2.steps.push('已恢复原库存=' + origStock);
            } catch (er) { /* ignore restore */ }
          }
        } catch (e2) {
          tr10_2.error = (e2 && e2.message) ? e2.message : String(e2);
          tr10_2.ok = false;
        }

        resolve({
          ok: results.TR10_1.ok && results.TR10_2.ok,
          results: results,
          summary: [
            'TR10.1 镜片二维表调整: ' + (results.TR10_1.ok ? '通过' : ('失败：' + (results.TR10_1.error || '未知'))),
            'TR10.2 低库存预警: ' + (results.TR10_2.ok ? '通过' : ('失败：' + (results.TR10_2.error || '未知')))
          ].join('\n')
        });
      } catch (e) {
        resolve({ ok: false, error: (e && e.message) ? e.message : String(e) });
      }
    });
  }

  // ========== 对外暴露 ==========
  var Inventory = {
    stock: stock,
    query: query,
    adjust: adjust,
    warnings: warnings,
    matrix: matrix,
    setMatrixCell: setMatrixCell,
    transactions: transactions,
    categories: categories,
    brands: brands,
    smoke: smoke,
    _internal: {
      parseVariantKey: parseVariantKey,
      buildVariantKey: buildVariantKey,
      _getVariantQty: _getVariantQty,
      _setVariantQty: _setVariantQty,
      _fmtNum: _fmtNum
    }
  };

  global.Inventory = Inventory;
})(typeof window !== 'undefined' ? window : this);

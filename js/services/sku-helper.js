/**
 * services/sku-helper.js —— 选商品帮助服务
 * 暴露 window.SkuHelper
 *  - search / matrix / pickLens / stockOf
 */
(function (global) {
  'use strict';

  var CATEGORY_LABEL = {
    frame: '镜架', lens: '镜片', contact: '隐形眼镜',
    solution: '护理液', accessory: '配件', service: '服务'
  };

  function adapter() {
    return global.StorageAdapter && global.StorageAdapter.getInstance();
  }

  function deepClone(obj) {
    if (obj == null) return obj;
    if (typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(deepClone);
    var out = {};
    for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = deepClone(obj[k]);
    return out;
  }

  function currentStoreId() {
    var a = global.Auth;
    if (a) {
      var u = a.currentUser && a.currentUser();
      if (u && u.storeId) return u.storeId;
    }
    var sa = adapter();
    if (sa) {
      var r = sa.list('stores', { limit: 1 });
      if (r && r.items && r.items[0]) return r.items[0].id;
    }
    return 'store_main';
  }

  // 度数字符串 key（用于 matrix.stocks 层级对象的 path）
  function _dKey(S, C, ADD) {
    function f(n) {
      var v = Number(n) || 0;
      return (v >= 0 ? '+' : '') + v.toFixed(2);
    }
    return 'S' + f(S) + '_C' + f(C) + '_ADD' + f(ADD);
  }

  // 获取或初始化 matrix.stocks 结构
  function _ensureMatrixStocks(sku) {
    if (!sku || !sku.matrix) return {};
    if (!sku.matrix.stocks || typeof sku.matrix.stocks !== 'object') {
      sku.matrix.stocks = {};
    }
    return sku.matrix.stocks;
  }

  // 读取某 cell 库存
  function _cellStock(sku, S, C, ADD) {
    if (!sku || !sku.matrix) return 0;
    var stocks = _ensureMatrixStocks(sku);
    var key = _dKey(S, C, ADD);
    var v = stocks[key];
    return typeof v === 'number' ? v : (sku.defaultMatrixStock || 0);
  }

  // 写入某 cell 库存（同时保存 SKU）
  function _setCellStock(sku, S, C, ADD, qty) {
    var sa = adapter();
    if (!sa) return;
    _ensureMatrixStocks(sku);
    sku.matrix.stocks[_dKey(S, C, ADD)] = Number(qty) || 0;
    sa.put('skus', sku);
  }

  // 生成/查找 镜片变体 ID：按 S/C/ADD 组合创建一条"子 SKU"记录，其 id 作为 sku_variant_id
  // 变体 SKU: id = parentId + '__' + dKey，parentSkuId = skuId，category='lens_variant'
  // 变体的 stock 同步于 matrix cell
  function _variantSkuId(sku, S, C, ADD) {
    return sku.id + '__' + _dKey(S, C, ADD);
  }

  function _upsertLensVariant(sku, S, C, ADD) {
    var sa = adapter();
    if (!sa) return null;
    var vid = _variantSkuId(sku, S, C, ADD);
    var variant = sa.get('skus', vid);
    var cellQty = _cellStock(sku, S, C, ADD);
    if (!variant) {
      variant = {
        id: vid,
        sku: (sku.sku || 'LENS') + '/' + _dKey(S, C, ADD),
        name: sku.name + ' ' + _dKey(S, C, ADD).replace(/_/g, ' '),
        category: 'lens_variant',
        parentSkuId: sku.id,
        brand: sku.brand,
        series: sku.series,
        unit: sku.unit || '片',
        cost: sku.cost,
        price: sku.price,
        memberPrice: sku.memberPrice,
        warnLine: sku.warnLine,
        overLine: sku.overLine,
        stock: cellQty,
        lensParams: { S: S, C: C, ADD: ADD },
        storeId: sku.storeId
      };
      sa.put('skus', variant);
      // 同步 matrix 库存（若此前未设置）
      if (!sku.matrix.stocks || typeof sku.matrix.stocks[_dKey(S, C, ADD)] !== 'number') {
        _setCellStock(sku, S, C, ADD, cellQty);
      }
    } else {
      // 同步 stock 与 matrix cell
      if (Number(variant.stock) !== cellQty) {
        variant.stock = cellQty;
        sa.put('skus', variant);
      }
    }
    return variant;
  }

  var SkuHelper = {};

  SkuHelper.CATEGORY_LABEL = CATEGORY_LABEL;

  /**
   * 搜索 SKU（排除已删除，可选过滤 category/brand/storeId）
   * 返回 {items, total}
   */
  SkuHelper.search = function (opts) {
    opts = opts || {};
    var sa = adapter();
    if (!sa) return { items: [], total: 0 };
    var storeId = opts.storeId || currentStoreId();
    var where = {};
    if (opts.category) where.category = opts.category;
    if (opts.brand) where.brand = opts.brand;
    // 过滤掉 lens_variant（由 pickLens 内部管理）
    var baseFilter = function (r) {
      return r.category !== 'lens_variant';
    };
    var q = (typeof opts.q === 'string' ? opts.q.trim() : '') || '';
    if (q) {
      return sa.query('skus', {
        q: q,
        where: Object.keys(where).length ? where : undefined,
        storeId: storeId,
        sort: { key: 'updatedAt', dir: 'desc' },
        limit: typeof opts.limit === 'number' ? opts.limit : 100,
        filter: baseFilter
      });
    }
    return sa.list('skus', {
      storeId: storeId,
      where: Object.keys(where).length ? where : undefined,
      sort: { key: 'updatedAt', dir: 'desc' },
      limit: typeof opts.limit === 'number' ? opts.limit : 200,
      filter: baseFilter
    });
  };

  /**
   * 返回镜片二维表（含各格当前库存），非镜片返回 null
   * 结构：
   *  {
   *    dim: ['S','C','ADD'],
   *    ranges: { S:[...], C:[...], ADD:[...] },
   *    cells: [ {S,C,ADD,stock,key} ... ]
   *  }
   */
  SkuHelper.matrix = function (skuId) {
    var sa = adapter();
    if (!sa || !skuId) return null;
    var sku = sa.get('skus', skuId);
    if (!sku) return null;
    if (!sku.matrix || typeof sku.matrix !== 'object') return null;
    var m = deepClone(sku.matrix);
    // 生成 cells 展开（默认取 2 维或 3 维）
    var cells = [];
    var Ss = m.ranges && m.ranges.S ? m.ranges.S : [];
    var Cs = m.ranges && m.ranges.C ? m.ranges.C : [0];
    var ADDs = m.ranges && m.ranges.ADD ? m.ranges.ADD : [0];
    // 为了控制数量，默认 ADD 只取 0（单光），除非调用方显式要渐进
    var useADD = Ss.length * Cs.length <= 100 ? ADDs.slice(0, 1) : [0];
    for (var si = 0; si < Ss.length; si++) {
      for (var ci = 0; ci < Cs.length; ci++) {
        for (var ai = 0; ai < useADD.length; ai++) {
          var S = Ss[si], C = Cs[ci], ADD = useADD[ai];
          cells.push({
            S: S, C: C, ADD: ADD,
            stock: _cellStock(sku, S, C, ADD),
            key: _dKey(S, C, ADD)
          });
        }
      }
    }
    m.cells = cells;
    m.skuId = sku.id;
    m.skuName = sku.name;
    return m;
  };

  /**
   * 选取镜片度数组合：返回对应 cell 的 sku_variant_id
   * 若不存在则自动建档（变体 SKU）并写入 0 库存，返回 id
   */
  SkuHelper.pickLens = function (skuId, params) {
    params = params || {};
    var sa = adapter();
    if (!sa || !skuId) throw new Error('pickLens: 参数缺失');
    var sku = sa.get('skus', skuId);
    if (!sku) throw new Error('pickLens: SKU 不存在');
    if (!sku.matrix) throw new Error('pickLens: 该 SKU 不是镜片 matrix 类型');
    var S = Number(params.S) || 0;
    var C = Number(params.C) || 0;
    var ADD = Number(params.ADD) || 0;

    // 保证 matrix cell 有库存条目（不存在则写入 0）
    var existing = _cellStock(sku, S, C, ADD);
    if (typeof sku.matrix.stocks[_dKey(S, C, ADD)] !== 'number') {
      _setCellStock(sku, S, C, ADD, 0);
    }
    var variant = _upsertLensVariant(sku, S, C, ADD);
    if (!variant) throw new Error('pickLens: 无法建档变体');
    // 用后重新拉取一次确保 stock 同步
    var v2 = sa.get('skus', variant.id);
    return v2 ? v2.id : variant.id;
  };

  /**
   * 返回当前库存数
   * - 对普通 SKU：id 为 sku.id，不传 {S,C,ADD} → sku.stock
   * - 对镜片（带 {S,C,ADD}）→ 返回对应 cell 库存
   * - 对 id 本身就是 lens_variant（变体 SKU） → 返回变体 stock
   */
  SkuHelper.stockOf = function (id, params) {
    var sa = adapter();
    if (!sa || !id) return 0;
    var sku = sa.get('skus', id);
    if (!sku) return 0;
    params = params || {};
    var hasDegree = (params.S !== undefined) || (params.C !== undefined) || (params.ADD !== undefined);
    // 变体 SKU：直接返回其 stock
    if (sku.category === 'lens_variant') {
      return Number(sku.stock) || 0;
    }
    if (sku.matrix && hasDegree) {
      return _cellStock(sku, params.S, params.C, params.ADD);
    }
    return Number(sku.stock) || 0;
  };

  global.SkuHelper = SkuHelper;
})(typeof window !== 'undefined' ? window : this);

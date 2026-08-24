/**
 * services/recycle.js —— 回收站服务
 * 暴露 window.Recycle
 * 依赖顺序：storage/adapter.js → services/recycle.js
 */
(function (global) {
  'use strict';

  var StorageAdapter = global.StorageAdapter;

  var DEFAULT_COLLECTIONS = [
    'customers', 'orders', 'prescriptions', 'skus', 'appointments', 'purchase_orders'
  ];

  // 集合中文名（供列表展示用）
  var COLLECTION_LABELS = {
    'customers': '客户',
    'orders': '订单',
    'prescriptions': '验光处方',
    'skus': '商品库存',
    'appointments': '预约',
    'purchase_orders': '采购单',
    'employees': '员工'
  };

  function _getAdapter() {
    if (StorageAdapter && typeof StorageAdapter.getInstance === 'function') {
      return StorageAdapter.getInstance();
    }
    return null;
  }

  function _labelOf(col) {
    return COLLECTION_LABELS[col] || col;
  }

  /**
   * 查询软删除记录（deletedAt 非空）
   * 若适配器实现了 recycle_bin 表，则也可直接查；这里走各表 includeDeleted 保证一致性。
   * @param {string[]} collections 集合名数组；默认 DEFAULT_COLLECTIONS
   * @returns {{ok:boolean, items:Array, total:number, byCollection:object, error?:string}}
   *   items 中每条：{_collection, id, _label, deletedAt, deletedBy?, name?, phone?, summary?}
   */
  function bin(collections) {
    try {
      var cols = Array.isArray(collections) && collections.length > 0
        ? collections
        : DEFAULT_COLLECTIONS.slice();

      var ad = _getAdapter();
      if (!ad) return { ok: false, items: [], total: 0, byCollection: {}, error: 'StorageAdapter 未就绪' };

      var all = [];
      var byCollection = {};
      for (var i = 0; i < cols.length; i++) {
        var col = cols[i];
        byCollection[col] = [];
        var res;
        try {
          res = ad.list(col, { includeDeleted: true, sort: [{ key: 'deletedAt', dir: 'desc' }] });
        } catch (e) {
          continue; // 未知的 collection 跳过
        }
        var arr = (res && res.items) || [];
        for (var j = 0; j < arr.length; j++) {
          var r = arr[j];
          if (!r || !r.deletedAt) continue;
          // 构造展示字段
          var summary = '';
          if (r.name) summary = r.name;
          else if (r.sku) summary = (r.sku + ' ' + (r.name || ''));
          else if (r.customerName) summary = r.customerName;
          else if (r.id) summary = String(r.id).slice(-6);

          var item = {
            _collection: col,
            _label: _labelOf(col),
            id: r.id,
            name: r.name || null,
            phone: r.phone || null,
            deletedAt: r.deletedAt,
            deletedBy: r.deletedBy || null,
            summary: summary,
            _raw: r
          };
          all.push(item);
          byCollection[col].push(item);
        }
      }

      // 统一按 deletedAt 倒序
      all.sort(function (a, b) {
        var ta = a.deletedAt || 0, tb = b.deletedAt || 0;
        return tb - ta;
      });

      return {
        ok: true,
        items: all,
        total: all.length,
        byCollection: byCollection,
        collections: cols.slice()
      };
    } catch (e) {
      return {
        ok: false, items: [], total: 0, byCollection: {},
        error: (e && e.message) ? e.message : String(e)
      };
    }
  }

  /**
   * 恢复某条软删除记录（清掉 deletedAt）
   * @param {string} collection 集合名
   * @param {string} id 记录 ID
   * @returns {boolean} 成功返回 true
   */
  function restore(collection, id) {
    try {
      if (!collection || !id) return false;
      var ad = _getAdapter();
      if (!ad) return false;

      // 用 includeDeleted=true 获取软删记录
      var list = ad.list(collection, {
        includeDeleted: true,
        filter: function (r) { return r && String(r.id) === String(id) && !!r.deletedAt; }
      });
      var items = (list && list.items) || [];
      if (!items.length) return false;

      var rec = items[0];
      delete rec.deletedAt;
      rec.updatedAt = Date.now();

      var r = ad.put(collection, rec);
      if (!r) return false;

      // 同时清理 recycle_bin 中的对应条目（如果存在）
      try {
        var binList = ad.list('recycle_bin', {
          where: { tableName: collection, recordId: String(id) }
        });
        var binItems = (binList && binItems) ? (binList.items || []) : [];
        for (var i = 0; i < binItems.length; i++) {
          ad.delete('recycle_bin', binItems[i].id, { soft: false });
        }
      } catch (e) { /* ignore */ }

      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * 物理清理 N 天以前的软删记录（维护用）
   * @param {number} days 保留天数；默认 30
   * @returns {{ok:boolean, purged:number, detail:object, error?:string}}
   */
  function purgeOlderThan(days) {
    try {
      days = typeof days === 'number' && days >= 0 ? days : 30;
      var ad = _getAdapter();
      if (!ad) return { ok: false, purged: 0, detail: {}, error: 'StorageAdapter 未就绪' };

      var cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
      var allCollections = DEFAULT_COLLECTIONS.concat(['employees', 'recycle_bin']);
      var purged = 0;
      var detail = {};

      for (var i = 0; i < allCollections.length; i++) {
        var col = allCollections[i];
        detail[col] = 0;
        var res;
        try {
          res = ad.list(col, { includeDeleted: true });
        } catch (e) { continue; }
        var arr = (res && res.items) || [];
        for (var j = 0; j < arr.length; j++) {
          var r = arr[j];
          if (r && r.deletedAt && r.deletedAt < cutoff) {
            try {
              var ok = ad.delete(col, r.id, { soft: false });
              if (ok) {
                purged++;
                detail[col]++;
              }
            } catch (e) { /* ignore */ }
          }
        }
      }

      return { ok: true, purged: purged, detail: detail };
    } catch (e) {
      return {
        ok: false, purged: 0, detail: {},
        error: (e && e.message) ? e.message : String(e)
      };
    }
  }

  var Recycle = {
    DEFAULT_COLLECTIONS: DEFAULT_COLLECTIONS.slice(),
    COLLECTION_LABELS: (function () { var o = {}; for (var k in COLLECTION_LABELS) o[k] = COLLECTION_LABELS[k]; return o; })(),
    bin: bin,
    restore: restore,
    purgeOlderThan: purgeOlderThan
  };

  global.Recycle = Recycle;
})(typeof window !== 'undefined' ? window : this);

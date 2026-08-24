/**
 * storage/adapter.js —— 存储层适配器（正式版：localStorage + seed）
 * 暴露 window.StorageAdapter
 *   - StorageAdapter.interface：抽象方法签名（list/get/put/delete/query/schema）
 *   - StorageAdapter.LocalAdapter：localStorage 实现（key=oerp.db.v1）
 *   - StorageAdapter.getInstance() / setInstance(inst)：单例管理
 */
(function (global) {
  'use strict';

  // ========================================================
  // 工具函数
  // ========================================================
  var DB_KEY = 'oerp.db.v1';

  // ULID-like 时间+随机 id（26 字符：8 位时间戳 36 进制 + 18 位随机）
  function genId() {
    var ts = Date.now();
    var timePart = ts.toString(36);
    while (timePart.length < 8) timePart = '0' + timePart;
    var chars = '0123456789abcdefghijklmnopqrstuvwxyz';
    var randPart = '';
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      var arr = new Uint8Array(18);
      global.crypto.getRandomValues(arr);
      for (var i = 0; i < 18; i++) randPart += chars[arr[i] % chars.length];
    } else {
      for (var j = 0; j < 18; j++) randPart += chars[Math.floor(Math.random() * chars.length)];
    }
    return timePart + randPart;
  }

  function readLS() {
    try {
      var raw = global.localStorage.getItem(DB_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) { return null; }
  }
  function writeLS(db) {
    try {
      global.localStorage.setItem(DB_KEY, JSON.stringify(db));
      return true;
    } catch (e) { return false; }
  }

  // 深拷贝（防止外部修改内部数据）
  function deepClone(obj) {
    if (obj == null) return obj;
    if (typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(deepClone);
    var out = {};
    for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = deepClone(obj[k]);
    return out;
  }

  // ========================================================
  // Schema 定义（用于导入校验 + 前端表结构描述）
  // ========================================================
  var SCHEMA_DEFS = {
    stores: {
      pk: 'id',
      fields: {
        id: 'string', name: 'string', code: 'string?', address: 'string?',
        phone: 'string?', contact: 'string?', createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    employees: {
      pk: 'id',
      fields: {
        id: 'string', phone: 'string', name: 'string', role: 'string',
        storeId: 'string', pin_salt: 'string', pin_hash: 'string',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    customers: {
      pk: 'id',
      fields: {
        id: 'string', name: 'string', gender: 'string?', birthday: 'string?',
        phone: 'string?', source: 'string?', tags: 'array?', firstVisitAt: 'string?',
        storeId: 'string', remark: 'string?', optometryHistory: 'array?',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    prescriptions: {
      pk: 'id',
      fields: {
        id: 'string', customerId: 'string', version: 'number',
        od: 'object', os: 'object', pd: 'number?', add: 'number?',
        biometry: 'object?', okLens: 'object?',
        optometrist: 'string?', receptionist: 'string?',
        followUpAt: 'string?', storeId: 'string',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    orders: {
      pk: 'id',
      fields: {
        id: 'string', customerId: 'string?', items: 'array',
        status: 'string', totalAmount: 'number', payable: 'number',
        paidAmount: 'number', deposit: 'number?', finalPayment: 'number?',
        payments: 'array', optometrist: 'string?', receptionist: 'string?',
        storeId: 'string', remark: 'string?',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    appointments: {
      pk: 'id',
      fields: {
        id: 'string', customerId: 'string?', customerName: 'string?', phone: 'string?',
        type: 'string', date: 'string', time: 'string',
        optometrist: 'string?', status: 'string', remark: 'string?',
        storeId: 'string',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    skus: {
      pk: 'id',
      fields: {
        id: 'string', sku: 'string', name: 'string', category: 'string',
        brand: 'string?', series: 'string?', code: 'string?',
        unit: 'string', cost: 'number', price: 'number', memberPrice: 'number?',
        warnLine: 'number?', overLine: 'number?', expireAt: 'string?',
        stock: 'number?', matrix: 'object?',
        storeId: 'string', tags: 'array?',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    stock_txn: {
      pk: 'id',
      fields: {
        id: 'string', skuId: 'string', type: 'string',
        qty: 'number', beforeQty: 'number', afterQty: 'number',
        refId: 'string?', refType: 'string?', remark: 'string?',
        storeId: 'string', operator: 'string?',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    stock_adjust: {
      pk: 'id',
      fields: {
        id: 'string', items: 'array', type: 'string', reason: 'string?',
        storeId: 'string', operator: 'string?',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    purchase_orders: {
      pk: 'id',
      fields: {
        id: 'string', supplierId: 'string?', supplierName: 'string?',
        items: 'array', totalAmount: 'number', status: 'string',
        storeId: 'string', operator: 'string?', remark: 'string?',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    purchase_items: {
      pk: 'id',
      fields: {
        id: 'string', purchaseOrderId: 'string', skuId: 'string',
        skuName: 'string', qty: 'number', cost: 'number', amount: 'number',
        storeId: 'string',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    recharge_txn: {
      pk: 'id',
      fields: {
        id: 'string', customerId: 'string', planId: 'string?',
        amount: 'number', bonus: 'number', balanceAfter: 'number',
        paymentMethod: 'string?', operator: 'string?', storeId: 'string',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    point_txn: {
      pk: 'id',
      fields: {
        id: 'string', customerId: 'string', type: 'string',
        points: 'number', balanceAfter: 'number', refId: 'string?',
        remark: 'string?', storeId: 'string',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    member_level_rules: {
      pk: 'id',
      fields: {
        id: 'string', level: 'string', minPoints: 'number',
        discount: 'number', benefits: 'array?',
        storeId: 'string',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    supplier: {
      pk: 'id',
      fields: {
        id: 'string', name: 'string', contact: 'string?', phone: 'string?',
        address: 'string?', remark: 'string?', storeId: 'string',
        createdAt: 'number', updatedAt: 'number', deletedAt: 'number?'
      }
    },
    recycle_bin: {
      pk: 'id',
      fields: {
        id: 'string', tableName: 'string', recordId: 'string', record: 'object',
        deletedBy: 'string?', storeId: 'string',
        createdAt: 'number', deletedAt: 'number'
      }
    },
    settings: {
      pk: 'id',
      fields: {
        id: 'string', key: 'string', value: 'any',
        storeId: 'string?',
        createdAt: 'number', updatedAt: 'number'
      }
    },
    point_rules: {
      pk: 'id',
      fields: {
        id: 'string', ruleKey: 'string', ruleName: 'string',
        points: 'number', condition: 'object?', storeId: 'string',
        createdAt: 'number', updatedAt: 'number'
      }
    },
    recharge_plans: {
      pk: 'id',
      fields: {
        id: 'string', name: 'string', amount: 'number', bonus: 'number',
        storeId: 'string',
        createdAt: 'number', updatedAt: 'number'
      }
    }
  };

  // 校验类型：'string' | 'number' | 'boolean' | 'object' | 'array' | 'any'，尾部 ? 表示可选
  function _matchType(val, typeStr) {
    if (!typeStr) return true;
    var optional = typeStr.slice(-1) === '?';
    var t = optional ? typeStr.slice(0, -1) : typeStr;
    if (val == null) return optional;
    switch (t) {
      case 'string': return typeof val === 'string';
      case 'number': return typeof val === 'number' && !isNaN(val);
      case 'boolean': return typeof val === 'boolean';
      case 'object': return typeof val === 'object' && !Array.isArray(val);
      case 'array': return Array.isArray(val);
      case 'any': return true;
      default: return true;
    }
  }

  // ========================================================
  // StorageAdapter 接口类（抽象方法签名）
  // ========================================================
  function StorageAdapter() {}

  // 抽象方法签名（便于 IDE/调试看到预期形状）
  StorageAdapter.interface = {
    list:   'list(name, {storeId?, filter?, sort?, limit?, offset?}) => {items:[], total}',
    get:    'get(name, id) => record|null',
    put:    'put(name, record) => record (自动生成 id/createdAt/updatedAt)',
    delete: 'delete(name, id, {soft=true}) => boolean',
    query:  'query(name, {q, where, storeId, sort?, limit?, offset?}) => {items:[], total}',
    schema: 'schema() => { [table]: {pk, fields} }'
  };

  StorageAdapter.prototype.list = function () { throw new Error('StorageAdapter.list 未实现'); };
  StorageAdapter.prototype.get = function () { throw new Error('StorageAdapter.get 未实现'); };
  StorageAdapter.prototype.put = function () { throw new Error('StorageAdapter.put 未实现'); };
  StorageAdapter.prototype.delete = function () { throw new Error('StorageAdapter.delete 未实现'); };
  StorageAdapter.prototype.query = function () { throw new Error('StorageAdapter.query 未实现'); };
  StorageAdapter.prototype.schema = function () { throw new Error('StorageAdapter.schema 未实现'); };

  // ========================================================
  // LocalAdapter（localStorage 实现）
  // ========================================================
  function LocalAdapter() {
    this._initDB();
  }
  LocalAdapter.prototype = Object.create(StorageAdapter.prototype);
  LocalAdapter.prototype.constructor = LocalAdapter;

  LocalAdapter.prototype._initDB = function () {
    var db = readLS();
    if (!db || !db.stores || !db.meta) {
      db = {
        stores: Object.create(null),
        meta: { version: 1, migratedAt: Date.now(), seedAt: null }
      };
      // 为每个 schema 表初始化空对象
      for (var t in SCHEMA_DEFS) if (Object.prototype.hasOwnProperty.call(SCHEMA_DEFS, t)) {
        db.stores[t] = Object.create(null);
      }
      writeLS(db);
    } else {
      // 兼容：补齐缺失的表
      var changed = false;
      for (var k in SCHEMA_DEFS) if (Object.prototype.hasOwnProperty.call(SCHEMA_DEFS, k)) {
        if (!db.stores[k]) { db.stores[k] = Object.create(null); changed = true; }
      }
      if (changed) writeLS(db);
    }
    this._db = db;
  };

  LocalAdapter.prototype._save = function () {
    writeLS(this._db);
  };

  LocalAdapter.prototype._ensureTable = function (name) {
    if (!this._db.stores[name]) this._db.stores[name] = Object.create(null);
    return this._db.stores[name];
  };

  // 返回 schema 定义
  LocalAdapter.prototype.schema = function () {
    return deepClone(SCHEMA_DEFS);
  };

  // list：返回 {items, total}；opts 支持 storeId/filter/sort/limit/offset
  LocalAdapter.prototype.list = function (name, opts) {
    opts = opts || {};
    var tbl = this._ensureTable(name);
    var arr = [];
    for (var id in tbl) if (Object.prototype.hasOwnProperty.call(tbl, id)) {
      var r = tbl[id];
      if (!r) continue;
      // 软删除默认过滤掉
      if (r.deletedAt && !opts.includeDeleted) continue;
      arr.push(r);
    }

    // storeId 过滤
    if (opts.storeId) {
      arr = arr.filter(function (r) { return r.storeId === opts.storeId; });
    }
    // filter 函数
    if (typeof opts.filter === 'function') {
      arr = arr.filter(opts.filter);
    }
    // where 精确匹配
    if (opts.where && typeof opts.where === 'object') {
      arr = arr.filter(function (r) {
        for (var k in opts.where) if (Object.prototype.hasOwnProperty.call(opts.where, k)) {
          if (r[k] !== opts.where[k]) return false;
        }
        return true;
      });
    }
    // sort：[{key, dir}] 或 {key, dir}
    if (opts.sort) {
      var sorts = Array.isArray(opts.sort) ? opts.sort : [opts.sort];
      arr.sort(function (a, b) {
        for (var i = 0; i < sorts.length; i++) {
          var s = sorts[i];
          var key = s.key; var dir = (s.dir || 'asc') === 'desc' ? -1 : 1;
          var va = a[key], vb = b[key];
          if (va == null && vb == null) continue;
          if (va == null) return dir;
          if (vb == null) return -dir;
          if (va < vb) return -1 * dir;
          if (va > vb) return 1 * dir;
        }
        return 0;
      });
    }

    var total = arr.length;
    // offset + limit
    if (typeof opts.offset === 'number') arr = arr.slice(opts.offset);
    if (typeof opts.limit === 'number') arr = arr.slice(0, opts.limit);

    return { items: deepClone(arr), total: total };
  };

  LocalAdapter.prototype.get = function (name, id) {
    var tbl = this._ensureTable(name);
    var r = tbl[id];
    if (!r || r.deletedAt) return null;
    return deepClone(r);
  };

  LocalAdapter.prototype.put = function (name, record) {
    if (!record || typeof record !== 'object') throw new Error('put: record 必须是对象');
    var tbl = this._ensureTable(name);
    var def = SCHEMA_DEFS[name];
    var pk = def ? def.pk : 'id';
    var now = Date.now();
    var isNew = false;
    var id = record[pk];

    if (id == null || id === '') {
      id = genId();
      record[pk] = id;
      isNew = true;
    } else if (!tbl[id]) {
      isNew = true;
    }

    var existing = tbl[id];
    if (isNew) {
      record.createdAt = record.createdAt || now;
    } else {
      record.createdAt = (existing && existing.createdAt) || record.createdAt || now;
    }
    record.updatedAt = now;

    tbl[id] = deepClone(record);
    this._save();
    return deepClone(tbl[id]);
  };

  LocalAdapter.prototype.delete = function (name, id, opts) {
    opts = opts || {};
    var soft = opts.soft !== false;
    var tbl = this._ensureTable(name);
    if (!tbl[id]) return false;

    if (soft) {
      tbl[id].deletedAt = Date.now();
      tbl[id].updatedAt = Date.now();
      // 同步到 recycle_bin
      try {
        var bin = this._ensureTable('recycle_bin');
        var binId = genId();
        bin[binId] = {
          id: binId, tableName: name, recordId: id,
          record: deepClone(tbl[id]),
          storeId: tbl[id].storeId || null,
          createdAt: Date.now(), deletedAt: Date.now()
        };
      } catch (e) { /* ignore */ }
      this._save();
      return true;
    } else {
      delete tbl[id];
      this._save();
      return true;
    }
  };

  // query：{q, where, storeId, sort?, limit?, offset?}
  // 模糊搜索字段：name/title/code/phone/tags/sku/brand/series/remark/contact/address
  LocalAdapter.prototype.query = function (name, params) {
    params = params || {};
    var me = this;
    var opts = {
      storeId: params.storeId,
      where: params.where,
      sort: params.sort,
      limit: params.limit,
      offset: params.offset,
      includeDeleted: !!params.includeDeleted
    };
    var q = typeof params.q === 'string' ? params.q.trim().toLowerCase() : '';

    if (q) {
      opts.filter = function (r) {
        var searchFields = ['name', 'title', 'code', 'phone', 'sku', 'brand', 'series', 'remark', 'contact', 'address'];
        for (var i = 0; i < searchFields.length; i++) {
          var k = searchFields[i];
          var v = r[k];
          if (v == null) continue;
          if (typeof v === 'string' && v.toLowerCase().indexOf(q) >= 0) return true;
          if (typeof v === 'number' && String(v).indexOf(q) >= 0) return true;
        }
        // tags 数组字段
        if (Array.isArray(r.tags)) {
          for (var j = 0; j < r.tags.length; j++) {
            if (String(r.tags[j]).toLowerCase().indexOf(q) >= 0) return true;
          }
        }
        return false;
      };
    }
    return me.list(name, opts);
  };

  // ========================================================
  // Seed 实现：从 data/seed.json 注入
  // ========================================================
  LocalAdapter.prototype.seed = function (force) {
    var me = this;
    return new Promise(function (resolve, reject) {
      if (me._db.meta.seedAt && !force) {
        resolve({ ok: true, seeded: false, msg: '已注入过种子数据，跳过。force=true 可重灌。' });
        return;
      }
      if (typeof global.fetch !== 'function') {
        resolve({ ok: false, seeded: false, error: 'fetch 不可用，无法加载 seed.json' });
        return;
      }
      global.fetch('data/seed.json', { cache: 'no-cache' })
        .then(function (resp) {
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          return resp.json();
        })
        .then(function (seedData) {
          var tables = seedData.stores || seedData; // 兼容两种格式
          var stats = {};
          // 空库：重写所有表
          for (var t in SCHEMA_DEFS) if (Object.prototype.hasOwnProperty.call(SCHEMA_DEFS, t)) {
            if (!tables[t]) continue;
            var tbl = {};
            var src = tables[t];
            // seed 里可能是数组或 {id: record}
            if (Array.isArray(src)) {
              for (var i = 0; i < src.length; i++) {
                var rec = deepClone(src[i]);
                var def = SCHEMA_DEFS[t];
                var pk = def ? def.pk : 'id';
                if (!rec[pk]) rec[pk] = genId();
                if (!rec.createdAt) rec.createdAt = Date.now();
                if (!rec.updatedAt) rec.updatedAt = Date.now();
                tbl[rec[pk]] = rec;
              }
            } else {
              for (var rid in src) if (Object.prototype.hasOwnProperty.call(src, rid)) {
                var r2 = deepClone(src[rid]);
                if (!r2.createdAt) r2.createdAt = Date.now();
                if (!r2.updatedAt) r2.updatedAt = Date.now();
                tbl[rid] = r2;
              }
            }
            me._db.stores[t] = tbl;
            stats[t] = Object.keys(tbl).length;
          }
          me._db.meta.seedAt = Date.now();
          me._save();
          resolve({ ok: true, seeded: true, stats: stats });
        })
        .catch(function (err) {
          reject(err);
        });
    });
  };

  // 导出完整 db（备份用）
  LocalAdapter.prototype._dumpFull = function () {
    return {
      stores: deepClone(this._db.stores),
      meta: deepClone(this._db.meta)
    };
  };

  // 导入完整 db（覆盖式，用于 Backup.importJSON）
  LocalAdapter.prototype._loadFull = function (data) {
    if (!data || typeof data !== 'object') throw new Error('数据格式错误');
    if (!data.stores || typeof data.stores !== 'object') throw new Error('缺少 stores 字段');
    if (!data.meta) data.meta = { version: 1, migratedAt: Date.now(), seedAt: Date.now() };

    // 校验 schema 顶层集合
    var schemaTables = Object.keys(SCHEMA_DEFS);
    for (var t in data.stores) if (Object.prototype.hasOwnProperty.call(data.stores, t)) {
      if (schemaTables.indexOf(t) < 0) throw new Error('未知集合：' + t);
      var tbl = data.stores[t];
      if (tbl && typeof tbl === 'object') {
        // 校验每条记录的 key 类型
        for (var id in tbl) if (Object.prototype.hasOwnProperty.call(tbl, id)) {
          if (typeof tbl[id] !== 'object' || tbl[id] == null) {
            throw new Error('集合 ' + t + ' 中记录 ' + id + ' 不是对象');
          }
        }
      }
    }

    // 备份旧数据用于回滚
    var oldDB = deepClone(this._db);
    try {
      var newDB = {
        stores: Object.create(null),
        meta: deepClone(data.meta)
      };
      // 合并：seed 里的表覆盖，未涉及的表保持 schema 定义空对象
      for (var st in SCHEMA_DEFS) if (Object.prototype.hasOwnProperty.call(SCHEMA_DEFS, st)) {
        newDB.stores[st] = data.stores[st] ? deepClone(data.stores[st]) : Object.create(null);
      }
      this._db = newDB;
      this._save();
      return { ok: true, oldDB: oldDB };
    } catch (e) {
      // 回滚
      this._db = oldDB;
      this._save();
      throw e;
    }
  };

  // ========================================================
  // 单例管理
  // ========================================================
  var _instance = null;

  StorageAdapter.getInstance = function () {
    if (!_instance) {
      _instance = new LocalAdapter();
    }
    return _instance;
  };

  StorageAdapter.setInstance = function (inst) {
    if (inst && typeof inst.list === 'function' && typeof inst.get === 'function' &&
        typeof inst.put === 'function' && typeof inst.delete === 'function' &&
        typeof inst.query === 'function' && typeof inst.schema === 'function') {
      _instance = inst;
      return true;
    }
    throw new Error('setInstance: 实例未实现 StorageAdapter 接口');
  };

  StorageAdapter.LocalAdapter = LocalAdapter;
  StorageAdapter.SCHEMA_DEFS = SCHEMA_DEFS;
  StorageAdapter._DB_KEY = DB_KEY;

  global.StorageAdapter = StorageAdapter;

  // 启动时自动 seed（空库时）
  if (typeof document !== 'undefined') {
    function _autoSeed() {
      try {
        var inst = StorageAdapter.getInstance();
        if (inst && typeof inst.seed === 'function') {
          inst.seed(false).then(function () {
            console.log('[StorageAdapter] 种子数据初始化完成');
          }).catch(function (err) {
            console.warn('[StorageAdapter] 种子数据加载失败（data/seed.json 可能未就绪）：', err.message || err);
          });
        }
      } catch (e) {
        console.warn('[StorageAdapter] 自动 seed 失败：', e.message || e);
      }
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', _autoSeed);
    } else {
      setTimeout(_autoSeed, 0);
    }
  }
})(typeof window !== 'undefined' ? window : this);

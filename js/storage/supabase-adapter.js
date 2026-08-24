/**
 * storage/supabase-adapter.js —— Supabase 存储适配器（占位空壳，Task16 完善）
 * 暴露 window.StorageAdapter.SupabaseAdapter
 * 未配置 URL/anonKey 时每个方法返回 Promise.reject 或空数据，不抛未捕获异常。
 */
(function (global) {
  'use strict';

  var StorageAdapter = global.StorageAdapter;
  if (!StorageAdapter) {
    console.error('[SupabaseAdapter] 请先加载 storage/adapter.js');
    return;
  }

  // 配置读取占位
  function getConfig() {
    try {
      var raw = global.localStorage.getItem('oerp.supabase');
      if (!raw) return null;
      var cfg = JSON.parse(raw);
      if (cfg && cfg.url && cfg.anonKey) return cfg;
      return null;
    } catch (e) { return null; }
  }

  function notConfigured() {
    return Promise.reject(new Error('SupabaseAdapter: 未配置 URL/anonKey，请先设置 StorageAdapter.setInstance 或配置 oerp.supabase'));
  }

  // ========================================================
  // SupabaseAdapter（空壳实现）
  // ========================================================
  function SupabaseAdapter(options) {
    this.options = options || {};
    this.url = this.options.url || null;
    this.anonKey = this.options.anonKey || null;
  }
  // 继承接口类，便于 instanceof 判断
  if (StorageAdapter.prototype) {
    SupabaseAdapter.prototype = Object.create(StorageAdapter.prototype);
    SupabaseAdapter.prototype.constructor = SupabaseAdapter;
  }

  SupabaseAdapter.prototype._isConfigured = function () {
    var cfg = getConfig();
    if (cfg) { this.url = cfg.url; this.anonKey = cfg.anonKey; }
    return !!(this.url && this.anonKey);
  };

  SupabaseAdapter.prototype.schema = function () {
    if (!this._isConfigured()) {
      // 即使未配置也返回 schema 定义（方便备份校验复用）
      if (StorageAdapter.SCHEMA_DEFS) return JSON.parse(JSON.stringify(StorageAdapter.SCHEMA_DEFS));
      return {};
    }
    // Task16 会实现：从远程拉取 schema
    return Promise.resolve({});
  };

  SupabaseAdapter.prototype.list = function (name, opts) {
    if (!this._isConfigured()) return Promise.resolve({ items: [], total: 0 });
    // Task16 实现：调用 Supabase REST
    return Promise.resolve({ items: [], total: 0 });
  };

  SupabaseAdapter.prototype.get = function (name, id) {
    if (!this._isConfigured()) return Promise.resolve(null);
    return Promise.resolve(null);
  };

  SupabaseAdapter.prototype.put = function (name, record) {
    if (!this._isConfigured()) return notConfigured();
    return notConfigured();
  };

  SupabaseAdapter.prototype.delete = function (name, id, opts) {
    if (!this._isConfigured()) return Promise.resolve(false);
    return Promise.resolve(false);
  };

  SupabaseAdapter.prototype.query = function (name, params) {
    if (!this._isConfigured()) return Promise.resolve({ items: [], total: 0 });
    return Promise.resolve({ items: [], total: 0 });
  };

  SupabaseAdapter.prototype.seed = function (force) {
    // Supabase 端不自动 seed，由后端管理
    return Promise.resolve({ ok: true, seeded: false, msg: 'SupabaseAdapter: 由后端管理数据，跳过 seed' });
  };

  StorageAdapter.SupabaseAdapter = SupabaseAdapter;
  global.SupabaseAdapter = SupabaseAdapter;
})(typeof window !== 'undefined' ? window : this);

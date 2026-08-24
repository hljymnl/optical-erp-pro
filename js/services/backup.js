/**
 * services/backup.js —— 数据导入导出工具
 * 暴露 window.Backup
 *   - Backup.exportJSON() 下载完整备份为 oerp-backup-YYYYMMDD-HHmmss.json
 *   - Backup.importJSON(file) 读上传 JSON → 校验 → 覆盖写库，支持回滚
 * 依赖：StorageAdapter（需在 adapter.js 后加载）
 */
(function (global) {
  'use strict';

  var StorageAdapter = global.StorageAdapter;

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function timestamp() {
    var d = new Date();
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
      '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
  }

  // 触发浏览器下载 Blob
  function _downloadBlob(blob, filename) {
    if (typeof document === 'undefined') throw new Error('document 不可用');
    var url = URL.createObjectURL(blob);
    try {
      var a = document.createElement('a');
      a.href = url;
      a.download = filename || 'oerp-backup.json';
      a.rel = 'noopener';
      // 兼容老浏览器
      if (typeof a.click === 'function') {
        a.click();
      } else {
        var evt = document.createEvent('MouseEvents');
        evt.initMouseEvent('click', true, true, window, 0, 0, 0, 0, 0, false, false, false, false, 0, null);
        a.dispatchEvent(evt);
      }
    } finally {
      // 延迟释放 URL
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 2000);
    }
  }

  // 读 File 对象为 JSON
  function _readFileAsJSON(file) {
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error('未提供文件')); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('文件读取失败')); };
      reader.onload = function () {
        try {
          var data = JSON.parse(String(reader.result || ''));
          resolve(data);
        } catch (e) {
          reject(new Error('JSON 解析失败：' + (e && e.message ? e.message : '格式错误')));
        }
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  // ========================================================
  // 公开 API
  // ========================================================

  /**
   * 导出 JSON 文件并触发浏览器下载
   * 返回 Promise<{ok, filename, stats}>
   */
  function exportJSON() {
    return new Promise(function (resolve, reject) {
      try {
        var inst = StorageAdapter.getInstance();
        var dump;
        if (inst && typeof inst._dumpFull === 'function') {
          dump = inst._dumpFull();
        } else {
          // 通用 fallback：遍历 schema 表 + list
          dump = { stores: {}, meta: { version: 1, exportedAt: Date.now() } };
          var schema = inst.schema();
          if (typeof schema.then === 'function') {
            reject(new Error('异步适配器暂不支持，请在 LocalAdapter 下使用'));
            return;
          }
          for (var t in schema) if (Object.prototype.hasOwnProperty.call(schema, t)) {
            var lr = inst.list(t);
            if (typeof lr.then === 'function') {
              reject(new Error('异步适配器暂不支持')); return;
            }
            var tbl = {};
            for (var i = 0; i < lr.items.length; i++) {
              var r = lr.items[i];
              tbl[r.id] = r;
            }
            dump.stores[t] = tbl;
          }
        }

        // 统计每个集合的条数
        var stats = {};
        var stores = dump.stores || {};
        for (var tn in stores) if (Object.prototype.hasOwnProperty.call(stores, tn)) {
          var tblObj = stores[tn];
          stats[tn] = tblObj && typeof tblObj === 'object' ? Object.keys(tblObj).length : 0;
        }

        // 加上导出标记
        dump.meta = dump.meta || {};
        dump.meta.exportedAt = dump.meta.exportedAt || Date.now();
        dump.meta.exporter = 'oerp-backup';
        dump.meta.format = 'oerp.db.v1';

        var json = JSON.stringify(dump);
        var blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        var filename = 'oerp-backup-' + timestamp() + '.json';
        _downloadBlob(blob, filename);
        resolve({ ok: true, filename: filename, stats: stats });
      } catch (e) {
        reject(e);
      }
    });
  }

  /**
   * 导入 JSON 文件并覆盖写库
   * @param {File} file - <input type="file"> 的 File 对象
   * @returns {Promise<{ok, stats, error}>}
   */
  function importJSON(file) {
    return _readFileAsJSON(file).then(function (data) {
      var inst = StorageAdapter.getInstance();
      // ① 校验顶层 stores + meta
      if (!data || typeof data !== 'object') throw new Error('文件内容不是合法对象');
      if (!data.stores || typeof data.stores !== 'object') throw new Error('缺少 stores 顶层字段');

      var schema = StorageAdapter.SCHEMA_DEFS || (StorageAdapter.getInstance().schema && StorageAdapter.getInstance().schema());
      var schemaTables = Object.keys(schema || {});

      // ① 校验 stores 下每个 key 属于已知集合
      for (var tn in data.stores) if (Object.prototype.hasOwnProperty.call(data.stores, tn)) {
        if (schemaTables.length > 0 && schemaTables.indexOf(tn) < 0) {
          throw new Error('发现未知集合：' + tn);
        }
      }

      // ② 校验每个集合内的记录类型 + id 类型
      for (var tn2 in data.stores) if (Object.prototype.hasOwnProperty.call(data.stores, tn2)) {
        var tbl = data.stores[tn2];
        if (!tbl || typeof tbl !== 'object' || Array.isArray(tbl)) {
          throw new Error('集合 ' + tn2 + ' 必须是 {id: record} 对象，不能是数组');
        }
        for (var rid in tbl) if (Object.prototype.hasOwnProperty.call(tbl, rid)) {
          var rec = tbl[rid];
          if (rec == null || typeof rec !== 'object' || Array.isArray(rec)) {
            throw new Error('集合 ' + tn2 + ' 的记录 ' + rid + ' 不是合法对象');
          }
          if (!rec.id) throw new Error('集合 ' + tn2 + ' 的记录缺少 id 字段');
          if (typeof rec.id !== 'string') throw new Error('集合 ' + tn2 + ' 的 id 必须是字符串');
        }
      }

      // ③ 写库：若适配器支持 _loadFull 就用它（内部会回滚）
      if (inst && typeof inst._loadFull === 'function') {
        var result = inst._loadFull(data);
        var statsOut = {};
        for (var tn3 in data.stores) if (Object.prototype.hasOwnProperty.call(data.stores, tn3)) {
          statsOut[tn3] = Object.keys(data.stores[tn3]).length;
        }
        return { ok: true, stats: statsOut, wrote: true };
      }

      // 通用 fallback：无 _loadFull 的适配器，手动 put
      // 简单方案：遍历 tables，全部删掉再 put
      throw new Error('当前适配器未实现 _loadFull，仅 LocalAdapter 支持覆盖式导入');
    });
  }

  /**
   * 便捷：在控制台中打开文件选择框（便于调试/自测）
   * 调用后会生成隐藏 <input type=file>，选择后执行 importJSON，返回 Promise
   */
  function pickAndImport() {
    return new Promise(function (resolve, reject) {
      try {
        if (typeof document === 'undefined') { reject(new Error('document 不可用')); return; }
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json,.json';
        input.style.display = 'none';
        input.onchange = function () {
          var f = input.files && input.files[0];
          document.body.removeChild(input);
          if (!f) { reject(new Error('未选择文件')); return; }
          importJSON(f).then(resolve, reject);
        };
        document.body.appendChild(input);
        // 触发选择
        try { input.click(); }
        catch (e) {
          document.body.removeChild(input);
          reject(new Error('无法触发文件选择：' + e.message));
        }
      } catch (e) { reject(e); }
    });
  }

  var Backup = {
    exportJSON: exportJSON,
    importJSON: importJSON,
    pickAndImport: pickAndImport,
    _internal: { _downloadBlob: _downloadBlob, _readFileAsJSON: _readFileAsJSON }
  };

  global.Backup = Backup;
  // 方便调试时确认
  if (typeof console !== 'undefined') {
    console.log('[Backup] 已挂载 window.Backup：exportJSON() / pickAndImport()');
  }
})(typeof window !== 'undefined' ? window : this);

/**
 * pages/optometry-detail.js —— 验光详情页
 * 暴露 window.Pages.optometryDetail(container, id)
 *   基本信息卡 / 双眼处方总览 / 生物测量 / OK镜
 *   历史版本下拉 → 两版差异高亮
 *   快捷按钮：编辑、生成新单（复制草稿）、打印
 *   复查提醒信息块
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Prescription = global.Prescription;
  var StorageAdapter = global.StorageAdapter;

  var Pages = global.Pages || (global.Pages = {});

  var state = {
    id: null,
    current: null,     // 当前展示版本（快照对象，含 .snapshotAt / .version）
    compareTo: null,   // 对比版本（null = 不对比）
    histList: []       // listHistory 返回的数组（[0] 最新）
  };

  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }
  function fmtDate(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return String(ts);
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0') + ' ' +
      String(d.getHours()).padStart(2, '0') + ':' +
      String(d.getMinutes()).padStart(2, '0');
  }
  function fmt2(num) {
    if (num == null) return '—';
    var n = Number(num);
    if (isNaN(n)) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(2);
  }
  function getCustomer(id) {
    try { return StorageAdapter.getInstance().get('customers', id); }
    catch (e) { return null; }
  }
  function daysBetween(from, to) {
    if (!from || !to) return null;
    var a = new Date(from), b = new Date(to);
    if (isNaN(a.getTime()) || isNaN(b.getTime())) return null;
    return Math.ceil((b.getTime() - a.getTime()) / 86400000);
  }

  Pages.optometryDetail = function (container, id) {
    state.id = id;
    reload();

    function reload() {
      var cur = Prescription.get(id);
      if (!cur) {
        container.innerHTML = '';
        container.appendChild(UI.el('div', { class: 'card' }, [
          UI.el('div', { class: 'empty' }, [
            UI.el('div', { class: 'empty-icon' }, '❌'),
            UI.el('div', { class: 'empty-title' }, '验光单不存在'),
            UI.el('div', { class: 'empty-sub' }, 'ID=' + id + '，可能已被删除')
          ])
        ]));
        return;
      }
      var hist = Prescription.listHistory(id) || [];
      state.histList = hist;
      state.current = hist[0] || cur;
      state.compareTo = null;
      render();
    }

    function render() {
      container.innerHTML = '';
      var cur = state.current;
      var customer = cur ? getCustomer(cur.customerId) : null;

      // === 顶部：返回 + 标题 + 版本选择 + 操作按钮 ===
      var backBtn = UI.el('button', {
        class: 'btn', style: 'margin-right:0.5rem;',
        onclick: function () { history.back(); }
      }, '← 返回');
      var titleWrap = UI.el('div', { style: 'flex:1;min-width:0;' }, [
        pageTitle(
          (customer ? customer.name : '客户') + '的验光处方',
          'ID：' + (cur ? cur.id : state.id) +
            ' · V' + (cur ? cur.version : '?') +
            ' · ' + ((cur && cur.typeLabel) || (Prescription.typeLabels && Prescription.typeLabels[cur && cur.type]) || (cur && cur.type) || '')
        )
      ]);

      // 历史版本对比下拉
      var histSelWrap = UI.el('div', {
        style: 'display:flex;align-items:center;gap:0.4rem;margin:0 0.6rem;flex-wrap:wrap;'
      });
      var currentSel = UI.el('select', {
        class: 'form-input',
        style: 'min-width:140px;'
      });
      buildHistOptions(currentSel, state.current, false);
      currentSel.addEventListener('change', function () {
        var v = Number(this.value);
        var hit = state.histList.find(function (h) { return Number(h.version) === v; });
        if (hit) { state.current = hit; render(); }
      });
      var compareSel = UI.el('select', {
        class: 'form-input',
        style: 'min-width:140px;'
      });
      var optNone = UI.el('option', { value: '' }, '不对比');
      compareSel.appendChild(optNone);
      buildHistOptions(compareSel, state.compareTo, true);
      compareSel.value = state.compareTo ? String(state.compareTo.version) : '';
      compareSel.addEventListener('change', function () {
        if (!this.value) { state.compareTo = null; }
        else {
          var v = Number(this.value);
          var hit = state.histList.find(function (h) { return Number(h.version) === v; });
          state.compareTo = hit || null;
        }
        render();
      });
      histSelWrap.appendChild(UI.el('span', { style: 'font-size:0.8rem;color:#666;' }, '当前版本：'));
      histSelWrap.appendChild(currentSel);
      histSelWrap.appendChild(UI.el('span', { style: 'font-size:0.8rem;color:#666;' }, '对比：'));
      histSelWrap.appendChild(compareSel);

      var header = UI.el('div', {
        style: 'display:flex;align-items:flex-start;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.8rem;'
      }, [backBtn, titleWrap, histSelWrap]);
      container.appendChild(header);

      // === 操作按钮卡 ===
      container.appendChild(buildActionCard());

      // === 基本信息卡 ===
      container.appendChild(buildBasicCard(customer));

      // === 复查提醒块 ===
      container.appendChild(buildFollowupAlert());

      // === 双眼处方总览（表格 + 差异高亮） ===
      container.appendChild(buildRxTable());

      // === 生物测量表 ===
      container.appendChild(buildBiometryCard());

      // === OK 镜表 ===
      container.appendChild(buildOKLensCard());

      // === 备注卡 ===
      if (cur && cur.remark) {
        container.appendChild(UI.el('div', { class: 'card', style: 'margin-top:0.8rem;' }, [
          UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '📝 备注'),
          UI.el('div', {
            style: 'padding:0.6rem;background:#fafafa;border-radius:6px;white-space:pre-wrap;line-height:1.6;'
          }, String(cur.remark))
        ]));
      }
    }

    function buildHistOptions(sel, target, withEmpty) {
      var hist = state.histList;
      if (!withEmpty) sel.innerHTML = '';
      hist.forEach(function (h) {
        var v = Number(h.version);
        var label = 'V' + v + ' · ' + fmtDate(h.snapshotAt || h.updatedAt || h.createdAt);
        if (h === state.histList[0]) label += '（最新）';
        var o = UI.el('option', { value: String(v) }, label);
        if (target && Number(target.version) === v) o.selected = true;
        sel.appendChild(o);
      });
    }

    // ====== 操作按钮卡 ======
    function buildActionCard() {
      var cur = state.current;
      var editBtn = UI.el('button', {
        class: 'btn btn-primary', style: 'margin-right:0.5rem;',
        onclick: function () { global.location.hash = '#/optometry/form/' + state.id; }
      }, '✏️ 编辑此单');
      var copyBtn = UI.el('button', {
        class: 'btn', style: 'margin-right:0.5rem;',
        onclick: function () {
          // 复制当前为草稿（draft id = 'copy_时间戳'，跳新增表单预填草稿）
          var newDraftId = 'copy_from_' + state.id + '_' + Date.now();
          var snap = {
            customerId: cur.customerId,
            optometristId: cur.optometristId,
            type: cur.type || 'subjective',
            date: todayStr(),
            od: cur.od ? Object.assign({}, cur.od) : {},
            os: cur.os ? Object.assign({}, cur.os) : {},
            pd: cur.pd,
            add: cur.add,
            biometry: cur.biometry ? deepClone(cur.biometry) : null,
            okLens: cur.okLens ? deepClone(cur.okLens) : null,
            followUpAt: cur.followUpAt,
            remark: (cur.remark ? cur.remark + '\n' : '') + '（复制自 V' + cur.version + '）'
          };
          // 清掉可能的 SE 保留字段
          if (snap.od && 'SE' in snap.od) { /* SE 由服务层重新算，保留也 OK */ }
          Prescription.saveDraft(newDraftId, snap);
          UI.toast('已复制为新单草稿，跳转到新增验光…', 'success');
          // 由于表单用 id 或 'new_xxx' 作 draftKey，这里简单 hash 跳 + 直接用草稿
          setTimeout(function () {
            global.location.hash = '#/optometry/form';
          }, 400);
        }
      }, '📋 生成新单（复制为草稿）');
      var printBtn = UI.el('button', {
        class: 'btn',
        onclick: function () {
          try {
            var w = window.open('', '_blank', 'width=800,height=1000');
            if (w) {
              w.document.write(buildPrintHtml(cur));
              w.document.close();
              setTimeout(function () { try { w.print(); } catch (e) {} }, 400);
            } else {
              UI.toast('浏览器拦截了弹窗，请允许后重试', 'warning');
            }
          } catch (e) {
            UI.toast('打印失败：' + (e.message || e), 'danger');
          }
        }
      }, '🖨️ 打印处方');
      return UI.el('div', { class: 'card', style: 'margin-bottom:0.8rem;' }, [
        UI.el('div', { style: 'display:flex;flex-wrap:wrap;gap:0.3rem;' }, [editBtn, copyBtn, printBtn])
      ]);
    }
    function deepClone(o) {
      try { return JSON.parse(JSON.stringify(o)); } catch (e) { return o; }
    }
    function todayStr() {
      var d = new Date();
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    // ====== 基本信息卡 ======
    function buildBasicCard(customer) {
      var cur = state.current;
      var items = [
        ['客户姓名', customer ? customer.name : '（ID: ' + (cur ? cur.customerId : '-') + '）'],
        ['客户手机', customer && customer.phone ? customer.phone : '—'],
        ['性别 / 生日', (customer && customer.gender ? customer.gender : '—') +
          ' / ' + ((customer && customer.birthday) || '—')],
        ['验光类型', (cur && cur.typeLabel) || (Prescription.typeLabels && Prescription.typeLabels[cur && cur.type]) || (cur && cur.type) || '—'],
        ['验光日期', cur && cur.date ? cur.date : (cur ? fmtDate(cur.createdAt) : '—')],
        ['验光师', cur && cur.optometrist ? cur.optometrist : '—'],
        ['版本号', 'V' + (cur ? cur.version : '?')],
        ['创建时间', fmtDate(cur && cur.createdAt)],
        ['更新时间', fmtDate(cur && cur.updatedAt)]
      ];
      var rows = items.map(function (it) {
        return UI.el('tr', null, [
          UI.el('td', {
            style: 'padding:6px 10px;background:#fafafa;color:#666;font-weight:500;width:140px;'
          }, it[0]),
          UI.el('td', { style: 'padding:6px 10px;' }, String(it[1]))
        ]);
      });
      return UI.el('div', { class: 'card', style: 'margin-bottom:0.8rem;' }, [
        UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '📋 基本信息'),
        UI.el('table', {
          style: 'width:100%;border-collapse:collapse;font-size:0.88rem;'
        }, UI.el('tbody', null, rows))
      ]);
    }

    // ====== 复查提醒块 ======
    function buildFollowupAlert() {
      var cur = state.current;
      var today = todayStr();
      var fuAt = cur && cur.followUpAt;
      var days = daysBetween(today, fuAt);
      var style, icon, text;
      if (!fuAt) {
        style = 'background:#f5f5f5;color:#888;border:1px solid #e0e0e0;';
        icon = '📅';
        text = '暂无复查日期安排';
      } else if (days == null) {
        style = 'background:#fff7e6;color:#d46b08;border:1px solid #ffd591;';
        icon = '⚠️';
        text = '复查日期格式异常：' + fuAt;
      } else if (days < 0) {
        style = 'background:#fff1f0;color:#cf1322;border:1px solid #ffa39e;';
        icon = '🔴';
        text = '复查已逾期 ' + Math.abs(days) + ' 天（应于 ' + fuAt + ' 复查）';
      } else if (days === 0) {
        style = 'background:#fff7e6;color:#d46b08;border:1px solid #ffd591;';
        icon = '🟠';
        text = '今天就是复查日（' + fuAt + '），请提醒客户到店';
      } else if (days <= 7) {
        style = 'background:#fff7e6;color:#d46b08;border:1px solid #ffd591;';
        icon = '🟡';
        text = '距复查还剩 ' + days + ' 天（' + fuAt + '），可提前联系客户预约';
      } else {
        style = 'background:#f6ffed;color:#389e0d;border:1px solid #b7eb8f;';
        icon = '🟢';
        text = '距复查还剩 ' + days + ' 天（' + fuAt + '）';
      }
      return UI.el('div', {
        class: 'card',
        style: style + 'margin-bottom:0.8rem;border-radius:8px;padding:0.8rem 1rem;'
      }, [
        UI.el('div', { style: 'display:flex;align-items:center;gap:0.6rem;' }, [
          UI.el('span', { style: 'font-size:1.3rem;' }, icon),
          UI.el('div', { style: 'flex:1;line-height:1.5;' }, text),
          UI.el('div', { style: 'font-size:0.78rem;opacity:0.8;' }, '今天 ' + today)
        ])
      ]);
    }

    // ====== 处方总览表（差异高亮） ======
    function buildRxTable() {
      var cur = state.current;
      var cmp = state.compareTo;

      function cell(valNew, valOld, isDiff) {
        if (!isDiff || !cmp || valNew === valOld) {
          return UI.el('td', {
            style: 'padding:8px 10px;text-align:center;font-family:monospace;'
          }, valNew == null ? '—' : String(valNew));
        }
        // 差异：红底红字
        return UI.el('td', {
          style: 'padding:8px 10px;text-align:center;font-family:monospace;' +
            'background:#fff1f0;color:#cf1322;font-weight:600;'
        }, [
          String(valNew == null ? '—' : valNew),
          UI.el('div', {
            style: 'font-size:0.7rem;font-weight:400;color:#888;opacity:0.8;'
          }, '原：' + (valOld == null ? '—' : valOld))
        ]);
      }

      function eyeSE(eye) {
        if (!eye) return null;
        return Prescription.calcSE(eye.S, eye.C);
      }
      var seCurOd = eyeSE(cur && cur.od);
      var seCurOs = eyeSE(cur && cur.os);
      var seCmpOd = cmp ? eyeSE(cmp.od) : null;
      var seCmpOs = cmp ? eyeSE(cmp.os) : null;

      var cols = ['S', 'C', 'AX', 'VA', 'PD', 'ADD', 'SE'];
      function rowFor(side) {
        var eyeCur = cur ? cur[side] : {};
        var eyeCmp = cmp ? cmp[side] : {};
        var seC = side === 'od' ? seCurOd : seCurOs;
        var seO = side === 'od' ? seCmpOd : seCmpOs;
        var vals = [
          [fmt2(eyeCur && eyeCur.S), fmt2(eyeCmp && eyeCmp.S)],
          [fmt2(eyeCur && eyeCur.C), fmt2(eyeCmp && eyeCmp.C)],
          [eyeCur && eyeCur.AX != null ? eyeCur.AX : '—',
            eyeCmp && eyeCmp.AX != null ? eyeCmp.AX : '—'],
          [eyeCur && eyeCur.VA != null ? eyeCur.VA : '—',
            eyeCmp && eyeCmp.VA != null ? eyeCmp.VA : '—'],
          [eyeCur && eyeCur.PD != null ? eyeCur.PD : '—',
            eyeCmp && eyeCur.PD != null ? eyeCmp.PD : '—'],
          [fmt2(eyeCur && eyeCur.ADD), fmt2(eyeCmp && eyeCmp.ADD)],
          [fmt2(seC), fmt2(seO)]
        ];
        var sideLabel = side === 'od' ? '右眼 OD' : '左眼 OS';
        var sideBg = side === 'od' ? '#fff7e6' : '#e6f4ff';
        var children = [UI.el('td', {
          style: 'padding:8px 10px;background:' + sideBg + ';font-weight:600;width:90px;'
        }, sideLabel)];
        for (var i = 0; i < vals.length; i++) {
          children.push(cell(vals[i][0], vals[i][1], true));
        }
        return UI.el('tr', null, children);
      }

      // 表头
      var headCells = [UI.el('th', { style: 'padding:8px 10px;background:#f5f5f5;' }, '眼别')]
        .concat(cols.map(function (c) {
          return UI.el('th', { style: 'padding:8px 10px;background:#f5f5f5;min-width:70px;' }, c);
        }));
      var headRow = UI.el('tr', null, headCells);

      // PD 总览 / ADD 总览行
      var commonRow = UI.el('tr', null, [
        UI.el('td', { style: 'padding:8px 10px;background:#fafafa;font-weight:600;' }, '公共'),
        cell(cur && cur.pd, cmp && cmp.pd, true),
        UI.el('td', { style: 'padding:8px;' }, '—'),
        UI.el('td', { style: 'padding:8px;' }, '—'),
        UI.el('td', { style: 'padding:8px;' }, '—'),
        UI.el('td', { style: 'padding:8px;' }, '—'),
        cell(cur && cur.add, cmp && cmp.add, true),
        UI.el('td', { style: 'padding:8px;' }, '—')
      ]);

      var tbody = UI.el('tbody', null, [rowFor('od'), rowFor('os'), commonRow]);
      var head = UI.el('thead', null, headRow);
      var tbl = UI.el('table', {
        style: 'width:100%;border-collapse:collapse;font-size:0.88rem;border:1px solid #eee;'
      }, [head, tbody]);

      var hint = '';
      if (cmp) {
        hint = '🔎 正在对比 V' + cur.version + '（当前）与 V' + cmp.version +
          '，红色背景表示 S/C/AX/SE 等字段有差异';
      }

      return UI.el('div', { class: 'card', style: 'margin-bottom:0.8rem;' }, [
        UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '🔬 双眼处方总览'),
        hint ? UI.el('div', {
          style: 'margin-bottom:0.5rem;padding:6px 10px;background:#fff7e6;' +
            'border-radius:4px;color:#d46b08;font-size:0.82rem;'
        }, hint) : null,
        tbl
      ]);
    }

    // ====== 生物测量卡 ======
    function buildBiometryCard() {
      var cur = state.current;
      var bio = cur && cur.biometry;
      var cmpBio = state.compareTo && state.compareTo.biometry;

      if (!bio || (bio.constructor === Object && Object.keys(bio).length === 0 &&
        !(bio.od && Object.keys(bio.od).length) && !(bio.os && Object.keys(bio.os).length)
        && bio.IOP_od == null && bio.IOP_os == null)) {
        return UI.el('div', { class: 'card', style: 'margin-bottom:0.8rem;' }, [
          UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '📏 生物测量'),
          UI.el('div', {
            style: 'padding:1rem;text-align:center;color:#888;'
          }, '暂无生物测量数据')
        ]);
      }
      var fields = [
        ['Flat K 平K', 'flatK'],
        ['Steep K 陡K', 'steepK'],
        ['K 平均', 'kAvg'],
        ['E 值', 'eValue'],
        ['HVID 可见虹膜', 'hvid'],
        ['WTW 白到白', 'wtw'],
        ['明瞳', 'pupilLight'],
        ['暗瞳', 'pupilDark'],
        ['CCT 角膜厚(μm)', 'cct'],
        ['AL 眼轴长(mm)', 'al']
      ];
      function td(v, ov) {
        if (!state.compareTo || v === ov) {
          return UI.el('td', {
            style: 'padding:6px 10px;text-align:center;font-family:monospace;'
          }, v == null ? '—' : String(v));
        }
        return UI.el('td', {
          style: 'padding:6px 10px;text-align:center;font-family:monospace;' +
            (v !== ov ? 'background:#fff1f0;color:#cf1322;' : '')
        }, v == null ? '—' : String(v));
      }
      var rows = fields.map(function (f) {
        var l = f[0], k = f[1];
        var od = bio.od ? bio.od[k] : null;
        var odO = cmpBio && cmpBio.od ? cmpBio.od[k] : null;
        var os = bio.os ? bio.os[k] : null;
        var osO = cmpBio && cmpBio.os ? cmpBio.os[k] : null;
        return UI.el('tr', null, [
          UI.el('td', {
            style: 'padding:6px 10px;background:#fafafa;color:#666;font-weight:500;'
          }, l),
          td(od, odO),
          td(os, osO)
        ]);
      });
      // IOP
      rows.push(UI.el('tr', null, [
        UI.el('td', {
          style: 'padding:6px 10px;background:#fafafa;color:#666;font-weight:500;'
        }, '眼压 IOP (mmHg)'),
        td(bio.IOP_od, cmpBio && cmpBio.IOP_od),
        td(bio.IOP_os, cmpBio && cmpBio.IOP_os)
      ]));

      return UI.el('div', { class: 'card', style: 'margin-bottom:0.8rem;' }, [
        UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '📏 生物测量（10项 × 双眼 + 眼压）'),
        UI.el('table', {
          style: 'width:100%;border-collapse:collapse;font-size:0.88rem;'
        }, [
          UI.el('thead', null, UI.el('tr', null, [
            UI.el('th', { style: 'padding:8px 10px;background:#f5f5f5;width:40%;' }, '项目'),
            UI.el('th', { style: 'padding:8px 10px;background:#fff7e6;' }, 'OD 右眼'),
            UI.el('th', { style: 'padding:8px 10px;background:#e6f4ff;' }, 'OS 左眼')
          ])),
          UI.el('tbody', null, rows)
        ])
      ]);
    }

    // ====== OK 镜卡 ======
    function buildOKLensCard() {
      var cur = state.current;
      var ok = cur && cur.okLens;
      var cmpOK = state.compareTo && state.compareTo.okLens;
      if (!ok || ((!ok.od || Object.keys(ok.od).length === 0) && (!ok.os || Object.keys(ok.os).length === 0))) {
        return UI.el('div', { class: 'card', style: 'margin-bottom:0.8rem;' }, [
          UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '💧 OK镜/RGP 参数'),
          UI.el('div', {
            style: 'padding:1rem;text-align:center;color:#888;'
          }, '暂无 OK 镜/RGP 数据（非该类型验光可留空）')
        ]);
      }
      var fields = [
        ['品牌', 'brand', 'text'],
        ['型号', 'model', 'text'],
        ['设计', 'design', 'text'],
        ['BC 基弧(mm)', 'bc'],
        ['RZD 反转弧深(mm)', 'rzd'],
        ['LZA 着陆角(°)', 'lza'],
        ['OAD 总直径(mm)', 'oad'],
        ['OZ 光学区(mm)', 'oz'],
        ['Lens Power(D)', 'lensPower'],
        ['Target Rx(D)', 'targetRx'],
        ['中央区状态', 'centralStatus', 'text']
      ];
      function td(v, ov) {
        var txt = v == null ? '—' : (typeof v === 'number' ? v.toFixed(2).replace(/\.?0+$/, '') : String(v));
        if (!state.compareTo || v === ov) {
          return UI.el('td', {
            style: 'padding:6px 10px;text-align:center;font-family:' + (typeof v === 'number' ? 'monospace;' : 'inherit;')
          }, txt);
        }
        return UI.el('td', {
          style: 'padding:6px 10px;text-align:center;' +
            (v !== ov ? 'background:#fff1f0;color:#cf1322;' : '')
        }, txt);
      }
      var rows = fields.map(function (f) {
        var l = f[0], k = f[1], t = f[2];
        var odV = ok && ok.od ? ok.od[k] : null;
        var odO = cmpOK && cmpOK.od ? cmpOK.od[k] : null;
        var osV = ok && ok.os ? ok.os[k] : null;
        var osO = cmpOK && cmpOK.os ? cmpOK.os[k] : null;
        return UI.el('tr', null, [
          UI.el('td', {
            style: 'padding:6px 10px;background:#fafafa;color:#666;font-weight:500;'
          }, l),
          td(odV, odO),
          td(osV, osO)
        ]);
      });
      return UI.el('div', { class: 'card', style: 'margin-bottom:0.8rem;' }, [
        UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '💧 OK镜/RGP 参数（11项 × 双眼）'),
        UI.el('table', {
          style: 'width:100%;border-collapse:collapse;font-size:0.88rem;'
        }, [
          UI.el('thead', null, UI.el('tr', null, [
            UI.el('th', { style: 'padding:8px 10px;background:#f5f5f5;width:40%;' }, '项目'),
            UI.el('th', { style: 'padding:8px 10px;background:#fff7e6;' }, 'OD 右眼'),
            UI.el('th', { style: 'padding:8px 10px;background:#e6f4ff;' }, 'OS 左眼')
          ])),
          UI.el('tbody', null, rows)
        ])
      ]);
    }

    // ====== 打印 HTML ======
    function buildPrintHtml(r) {
      if (!r) return '';
      var cust = getCustomer(r.customerId);
      var eye = function (o) {
        if (!o) return '<td>—</td><td>—</td><td>—</td><td>—</td>';
        return '<td>' + fmt2(o.S) + '</td><td>' + fmt2(o.C) + '</td><td>' +
          (o.AX != null ? o.AX : '—') + '</td><td>' +
          (o.VA != null ? o.VA : '—') + '</td>';
      };
      var se = function (o) {
        if (!o) return '—';
        var s = Prescription.calcSE(o.S, o.C);
        return s == null ? '—' : (s > 0 ? '+' : '') + s.toFixed(2);
      };
      var head = '<!doctype html><html><head><meta charset="utf-8"><title>验光处方单 ' + r.id +
        '</title><style>' +
        'body{font-family:"Helvetica Neue",Arial,"PingFang SC","Microsoft YaHei",sans-serif;padding:20px;color:#222;}' +
        'h1{text-align:center;font-size:22px;margin:0 0 6px;}' +
        '.sub{text-align:center;font-size:13px;color:#666;margin-bottom:20px;}' +
        '.info{border:1px solid #ccc;padding:12px;margin-bottom:16px;font-size:13px;}' +
        '.info td{padding:4px 8px;}' +
        'table{width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px;}' +
        'th,td{border:1px solid #999;padding:8px;text-align:center;}' +
        'th{background:#f5f5f5;}' +
        '.foot{margin-top:30px;font-size:13px;color:#666;display:flex;justify-content:space-between;}' +
        'h3{font-size:16px;margin:20px 0 8px;padding-left:8px;border-left:4px solid #1677ff;}' +
        '</style></head><body>' +
        '<h1>🔬 验光处方单</h1>' +
        '<div class="sub">ID：' + r.id + ' · 版本 V' + r.version + ' · ' + ((r && r.typeLabel) || (r && r.type) || '') + '</div>' +
        '<div class="info"><table style="width:100%;border:none;"><tr>' +
        '<td style="border:none;"><b>客户：</b>' + (cust ? cust.name : '-') + '</td>' +
        '<td style="border:none;"><b>手机：</b>' + (cust && cust.phone ? cust.phone : '-') + '</td>' +
        '<td style="border:none;"><b>性别/年龄：</b>' + ((cust && cust.gender) || '-') + ' / ' + (cust && cust.birthday ? cust.birthday : '-') + '</td>' +
        '</tr><tr>' +
        '<td style="border:none;"><b>验光师：</b>' + (r.optometrist || '-') + '</td>' +
        '<td style="border:none;"><b>验光日期：</b>' + (r.date || fmtDate(r.createdAt)) + '</td>' +
        '<td style="border:none;"><b>复查日期：</b>' + (r.followUpAt || '-') + '</td>' +
        '</tr></table></div>' +
        '<h3>屈光处方</h3>' +
        '<table><tr><th>眼别</th><th>S 球镜(D)</th><th>C 柱镜(D)</th><th>AX 轴位</th><th>VA 视力</th><th>PD(mm)</th><th>ADD(D)</th><th>SE(D)</th></tr>' +
        '<tr><td>右眼 OD</td>' + eye(r.od) +
        '<td>' + ((r.od && r.od.PD != null) ? r.od.PD : '—') + '</td>' +
        '<td>' + fmt2(r.od && r.od.ADD) + '</td>' +
        '<td>' + se(r.od) + '</td></tr>' +
        '<tr><td>左眼 OS</td>' + eye(r.os) +
        '<td>' + ((r.os && r.os.PD != null) ? r.os.PD : '—') + '</td>' +
        '<td>' + fmt2(r.os && r.os.ADD) + '</td>' +
        '<td>' + se(r.os) + '</td></tr>' +
        '<tr><td>公共</td><td colspan="3">瞳距 PD 共 ' + (r.pd != null ? r.pd + ' mm' : '—') + '</td>' +
        '<td>—</td><td>—</td><td>' + fmt2(r.add) + '</td><td>—</td></tr>' +
        '</table>' +
        (r.remark ? '<h3>备注</h3><div style="padding:12px;border:1px solid #ccc;min-height:50px;white-space:pre-wrap;">' + String(r.remark) + '</div>' : '') +
        '<div class="foot">' +
        '<span>验光师签字：____________</span>' +
        '<span>打印时间：' + (new Date()).toLocaleString('zh-CN') + '</span>' +
        '</div></body></html>';
      return head;
    }
  };
})(typeof window !== 'undefined' ? window : this);

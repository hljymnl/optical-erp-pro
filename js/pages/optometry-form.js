/**
 * pages/optometry-form.js —— 验光表单页（新建/编辑）
 * 暴露 window.Pages.optometryForm(container, id=null, customerId=null)
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Prescription = global.Prescription;
  var StorageAdapter = global.StorageAdapter;

  var Pages = global.Pages || (global.Pages = {});

  // ======== 工具 ========
  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDays(dateStr, days) {
    var d = dateStr ? new Date(dateStr) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    d.setDate(d.getDate() + (days || 0));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function numOrNull(v) {
    if (v === '' || v == null) return null;
    var n = Number(v);
    return isNaN(n) ? null : n;
  }
  function valStr(v) {
    if (v == null || v === '') return '';
    return String(v);
  }

  // ======== 员工 / 客户查询 ========
  function getOptometrists() {
    try {
      var sa = StorageAdapter.getInstance();
      return sa.list('employees', { storeId: 'store_main', where: { role: 'optometrist' } }).items || [];
    } catch (e) { return []; }
  }
  function searchCustomers(kw) {
    try {
      var sa = StorageAdapter.getInstance();
      return sa.query('customers', { q: kw, storeId: 'store_main', limit: 50 }).items || [];
    } catch (e) { return []; }
  }
  function getCustomer(id) {
    try {
      var sa = StorageAdapter.getInstance();
      return sa.get('customers', id);
    } catch (e) { return null; }
  }

  // ======== 主渲染 ========
  Pages.optometryForm = function (container, id, preCustomerId) {
    var isEdit = !!id;
    var draftId = id || ('new_' + (preCustomerId || 'x') + '_' + Date.now());
    var form = {
      id: id || null,
      customerId: preCustomerId || '',
      customerName: '',
      customerPhone: '',
      optometristId: '',
      type: 'subjective',
      date: todayStr(),
      od: { S: null, C: null, AX: null, VA: null },
      os: { S: null, C: null, AX: null, VA: null },
      pd: null,
      add: null,
      biometry: { od: {}, os: {}, IOP_od: null, IOP_os: null },
      okLens: { od: {}, os: {} },
      followUpAt: addDays(todayStr(), 30),
      remark: ''
    };

    // 草稿提示条
    var draftHint = UI.el('div', {
      id: 'oerp_draft_hint',
      style: 'display:none;position:fixed;top:8px;right:8px;z-index:999;padding:6px 12px;border-radius:6px;' +
        'background:#e6fffb;color:#08979c;border:1px solid #87e8de;font-size:0.78rem;'
    }, '💾 草稿已自动保存');

    // 如果是编辑模式，先读取现有数据
    var editSnapshot = null;
    if (isEdit) {
      editSnapshot = Prescription.get(id);
      if (editSnapshot) {
        mergeRecord(editSnapshot);
      }
    }
    // 再尝试读取草稿（草稿优先）
    var draft = Prescription.loadDraft(draftId);
    if (draft && draft.snapshot) {
      var useDraft = !isEdit;
      if (isEdit) {
        // 编辑模式：草稿 updatedAt 晚于记录 updatedAt 才采用
        useDraft = (draft.savedAt || 0) > ((editSnapshot && editSnapshot.updatedAt) || 0);
      }
      if (useDraft) {
        for (var k in draft.snapshot) if (draft.snapshot.hasOwnProperty(k)) {
          form[k] = draft.snapshot[k];
        }
        if (typeof UI === 'object' && UI.toast) {
          try { UI.toast('已自动恢复草稿', 'success'); } catch (e) {}
        }
      }
    }

    function mergeRecord(r) {
      if (!r) return;
      form.id = r.id || form.id;
      form.customerId = r.customerId || form.customerId;
      form.optometristId = r.optometristId || form.optometristId;
      form.type = r.type || form.type;
      form.date = r.date || form.date;
      form.od = r.od ? Object.assign({}, r.od) : form.od;
      form.os = r.os ? Object.assign({}, r.os) : form.os;
      form.pd = (r.pd != null) ? r.pd : form.pd;
      form.add = (r.add != null) ? r.add : form.add;
      form.biometry = r.biometry ? deepClone(r.biometry) : form.biometry;
      form.okLens = r.okLens ? deepClone(r.okLens) : form.okLens;
      form.followUpAt = r.followUpAt || form.followUpAt;
      form.remark = r.remark || form.remark;
      // 填充客户名
      var c = getCustomer(form.customerId);
      if (c) { form.customerName = c.name; form.customerPhone = c.phone || ''; }
    }
    function deepClone(o) {
      try { return JSON.parse(JSON.stringify(o)); } catch (e) { return o; }
    }

    container.innerHTML = '';
    container.appendChild(draftHint);

    var docBody = document.body || document.documentElement;
    if (docBody && draftHint && !document.getElementById('oerp_draft_hint')) {
      // fallback: append nothing
    }
    // 改为挂到 container 外的 body，保证全局可见
    try {
      if (!document.getElementById('oerp_draft_hint')) {
        document.body.appendChild(draftHint);
      } else {
        draftHint = document.getElementById('oerp_draft_hint');
      }
    } catch (e) {}

    // 顶部标题 + 返回按钮
    var backBtn = UI.el('button', {
      class: 'btn', style: 'margin-right:0.5rem;',
      onclick: function () { history.back(); }
    }, '← 返回');
    var title = UI.el('div', { style: 'flex:1;' }, [
      pageTitle((isEdit ? '编辑验光处方' : '新增验光处方'),
        (isEdit ? 'ID：' + id : '录入客户验光数据'))
    ]);
    var header = UI.el('div', {
      style: 'display:flex;align-items:center;margin-bottom:0.8rem;'
    }, [backBtn, title]);
    container.appendChild(header);

    // ============ 基本信息卡 ============
    var basicCard = buildBasicCard();
    container.appendChild(basicCard);

    // ============ Tab 容器 ============
    var tabCont = UI.el('div', null);
    container.appendChild(tabCont);

    var currentTab = 'prescription';
    function switchTab(name) {
      currentTab = name;
      renderTabs();
    }
    function renderTabs() {
      tabCont.innerHTML = '';
      var tabs = [
        { key: 'prescription', label: '🔬 屈光处方' },
        { key: 'biometry', label: '📏 生物测量' },
        { key: 'oklens', label: '💧 OK镜/RGP' }
      ];
      var tabBar = UI.el('div', {
        style: 'display:flex;gap:0.25rem;margin-bottom:0.6rem;border-bottom:1px solid #eee;'
      });
      tabs.forEach(function (t) {
        var active = currentTab === t.key;
        var btn = UI.el('button', {
          class: 'btn',
          style: (active
            ? 'border-bottom:3px solid #1677ff;color:#1677ff;background:#f0f5ff;'
            : 'border-bottom:3px solid transparent;') +
            'border-radius:4px 4px 0 0;border-left:none;border-right:none;border-top:none;',
          onclick: function () { switchTab(t.key); }
        }, t.label);
        tabBar.appendChild(btn);
      });
      tabCont.appendChild(tabBar);

      if (currentTab === 'prescription') tabCont.appendChild(buildPrescriptionCard());
      else if (currentTab === 'biometry') tabCont.appendChild(buildBiometryCard());
      else if (currentTab === 'oklens') tabCont.appendChild(buildOKLensCard());
    }
    renderTabs();

    // ============ 复查 + 备注卡 ============
    var followCard = buildFollowCard();
    container.appendChild(followCard);

    // ============ 保存按钮区 ============
    var actions = buildActions();
    container.appendChild(actions);

    // ============ 防抖自动草稿 ============
    var draftTimer = null;
    function touchDraft() {
      if (draftTimer) clearTimeout(draftTimer);
      draftTimer = setTimeout(function () {
        try {
          Prescription.saveDraft(draftId, {
            customerId: form.customerId,
            optometristId: form.optometristId,
            type: form.type,
            date: form.date,
            od: form.od, os: form.os,
            pd: form.pd, add: form.add,
            biometry: form.biometry, okLens: form.okLens,
            followUpAt: form.followUpAt,
            remark: form.remark
          });
          showDraftHint();
        } catch (e) {}
      }, 15000);
    }
    function showDraftHint() {
      if (!draftHint) return;
      draftHint.style.display = 'block';
      setTimeout(function () {
        if (draftHint) draftHint.style.display = 'none';
      }, 2000);
    }

    // ====== 基本信息卡 ======
    function buildBasicCard() {
      // 客户选择 + 搜索
      var custNameBox = UI.el('div', {
        style: 'position:relative;'
      });
      var custNameInput = UI.el('input', {
        class: 'form-input', type: 'text',
        placeholder: '点击搜索客户（姓名/手机号）',
        value: form.customerName
          ? (form.customerName + (form.customerPhone ? ' ( ' + form.customerPhone + ' )' : ''))
          : ''
      });
      custNameInput.addEventListener('focus', openCustomerPicker);
      custNameInput.addEventListener('click', openCustomerPicker);
      custNameBox.appendChild(custNameInput);
      var custPicker = UI.el('div', {
        id: 'oerp_cust_picker',
        style: 'display:none;position:absolute;z-index:50;background:#fff;border:1px solid #ddd;' +
          'border-radius:6px;max-height:280px;overflow:auto;left:0;right:0;top:calc(100% + 2px);box-shadow:0 4px 12px rgba(0,0,0,0.08);'
      });
      custNameBox.appendChild(custPicker);

      function openCustomerPicker() {
        custPicker.style.display = 'block';
        renderPickerList(searchCustomers(custNameInput.value));
      }
      function renderPickerList(list) {
        custPicker.innerHTML = '';
        if (!list || list.length === 0) {
          custPicker.appendChild(UI.el('div', {
            style: 'padding:12px;text-align:center;color:#999;font-size:0.8rem;'
          }, '未找到匹配客户，可在搜索框输入姓名/手机号'));
          return;
        }
        list.forEach(function (c) {
          var item = UI.el('div', {
            style: 'padding:8px 12px;border-bottom:1px solid #f0f0f0;cursor:pointer;'
          }, [
            UI.el('div', { style: 'font-weight:600;' }, c.name +
              (c.gender ? '（' + c.gender + '）' : '')),
            UI.el('div', { style: 'font-size:0.78rem;color:#888;' },
              (c.phone || '无手机') + (c.birthday ? ' · ' + c.birthday : ''))
          ]);
          item.addEventListener('click', function () {
            form.customerId = c.id;
            form.customerName = c.name;
            form.customerPhone = c.phone || '';
            custNameInput.value = c.name + (c.phone ? ' ( ' + c.phone + ' )' : '');
            custPicker.style.display = 'none';
            touchDraft();
          });
          custPicker.appendChild(item);
        });
      }
      // 边输入边搜索
      custNameInput.addEventListener('input', function () {
        if (custPicker.style.display !== 'block') custPicker.style.display = 'block';
        renderPickerList(searchCustomers(this.value));
      });
      // 点击其他地方关闭
      document.addEventListener('click', function (e) {
        if (!custNameBox.contains(e.target)) custPicker.style.display = 'none';
      });

      // 验光师下拉
      var optos = getOptometrists();
      var optoSel = UI.el('select', { class: 'form-input' });
      optoSel.appendChild(UI.el('option', { value: '' }, '请选择验光师'));
      optos.forEach(function (e) {
        var o = UI.el('option', { value: e.id }, e.name);
        if (e.id === form.optometristId) o.selected = true;
        optoSel.appendChild(o);
      });
      optoSel.addEventListener('change', function () {
        form.optometristId = this.value;
        touchDraft();
      });

      // 验光类型下拉
      var typeSel = UI.el('select', { class: 'form-input' });
      var tls = Prescription.typeLabels || {};
      Object.keys(tls).forEach(function (k) {
        var o = UI.el('option', { value: k }, tls[k]);
        if (k === form.type) o.selected = true;
        typeSel.appendChild(o);
      });
      typeSel.addEventListener('change', function () {
        form.type = this.value;
        var days = Prescription.defaultFollowDays[this.value] || 30;
        form.followUpAt = addDays(form.date, days);
        if (followUpInput) followUpInput.value = form.followUpAt;
        touchDraft();
      });

      // 验光日期
      var dateInput = UI.el('input', {
        class: 'form-input', type: 'date',
        value: form.date
      });
      dateInput.addEventListener('change', function () {
        form.date = this.value;
        if (form.followUpAt) {
          // 自动调整复查日期：保持与验光日期的差值
          var curFollow = new Date(form.followUpAt);
          var curDate = new Date(form.date || todayStr());
          if (!isNaN(curFollow.getTime()) && !isNaN(curDate.getTime())) {
            var diffDays = Math.round((curFollow.getTime() - (new Date(editSnapshot ? (editSnapshot.date || todayStr()) : todayStr())).getTime()) / 86400000);
            form.followUpAt = addDays(form.date, Math.max(diffDays, Prescription.defaultFollowDays[form.type] || 30));
            if (followUpInput) followUpInput.value = form.followUpAt;
          }
        }
        touchDraft();
      });

      var basicBody = UI.el('div', {
        style: 'display:grid;grid-template-columns:repeat(2, 1fr);gap:0.5rem;'
      }, [
        formField('客户', custNameBox),
        formField('验光日期', dateInput),
        formField('验光师', optoSel),
        formField('验光类型', typeSel)
      ]);

      return UI.el('div', { class: 'card', style: 'margin-bottom:0.8rem;' }, [
        UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '📋 基本信息'),
        basicBody
      ]);
    }

    function formField(label, control, helpText) {
      return UI.el('div', { class: 'form-item' }, [
        UI.el('label', { class: 'form-label' }, label),
        control,
        helpText ? UI.el('div', { class: 'form-tip' }, helpText) : null
      ]);
    }

    // ====== 屈光处方 Tab ======
    function buildPrescriptionCard() {
      var seOd = UI.el('span', {
        id: 'se_od',
        style: 'font-weight:600;color:#1677ff;font-family:monospace;'
      }, calcSEDisplay(form.od));
      var seOs = UI.el('span', {
        id: 'se_os',
        style: 'font-weight:600;color:#1677ff;font-family:monospace;'
      }, calcSEDisplay(form.os));

      function recalcSE() {
        seOd.textContent = calcSEDisplay(form.od);
        seOs.textContent = calcSEDisplay(form.os);
      }

      // OD 字段
      var odInputs = eyeBlock('od', '右眼（OD）', form.od, recalcSE);
      var osInputs = eyeBlock('os', '左眼（OS）', form.os, recalcSE);

      // PD / ADD
      var pdInput = UI.el('input', {
        class: 'form-input', type: 'number', step: '0.5',
        placeholder: 'mm',
        value: valStr(form.pd)
      });
      pdInput.addEventListener('input', function () { form.pd = numOrNull(this.value); touchDraft(); });
      var addInput = UI.el('input', {
        class: 'form-input', type: 'number', step: '0.25',
        placeholder: '下加光（老花/渐进）',
        value: valStr(form.add)
      });
      addInput.addEventListener('input', function () { form.add = numOrNull(this.value); touchDraft(); });

      var twoCol = UI.el('div', {
        style: 'display:grid;grid-template-columns:1fr 1fr;gap:0.8rem;margin-bottom:0.6rem;'
      }, [odInputs, osInputs]);

      var commonRow = UI.el('div', {
        style: 'display:grid;grid-template-columns:repeat(2, 1fr);gap:0.5rem;'
      }, [
        formField('PD 瞳距 (mm)', pdInput),
        formField('ADD 下加光 (D)', addInput)
      ]);

      return UI.el('div', { class: 'card' }, [
        UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '🔬 屈光处方（球柱轴 & SE 自动计算）'),
        twoCol,
        commonRow
      ]);
    }

    function eyeBlock(side, label, data, onRecalc) {
      var sInp = UI.el('input', {
        class: 'form-input', type: 'number', step: '0.25', placeholder: '球镜 S',
        value: valStr(data.S)
      });
      var cInp = UI.el('input', {
        class: 'form-input', type: 'number', step: '0.25', placeholder: '柱镜 C',
        value: valStr(data.C)
      });
      var axInp = UI.el('input', {
        class: 'form-input', type: 'number', step: '1', placeholder: '轴位 AX 1-180',
        value: valStr(data.AX)
      });
      var vaInp = UI.el('input', {
        class: 'form-input', type: 'number', step: '0.05', placeholder: '视力 VA',
        value: valStr(data.VA)
      });
      var pdInp = UI.el('input', {
        class: 'form-input', type: 'number', step: '0.5', placeholder: '单眼瞳距',
        value: valStr(data.PD)
      });
      var addInp = UI.el('input', {
        class: 'form-input', type: 'number', step: '0.25', placeholder: '下加光',
        value: valStr(data.ADD)
      });
      var seDisplay = UI.el('span', {
        style: 'font-weight:600;color:#1677ff;font-family:monospace;font-size:0.95rem;'
      }, calcSEDisplay(data));

      function update() {
        data.S = numOrNull(sInp.value);
        data.C = numOrNull(cInp.value);
        data.AX = numOrNull(axInp.value);
        data.VA = numOrNull(vaInp.value);
        data.PD = numOrNull(pdInp.value);
        data.ADD = numOrNull(addInp.value);
        seDisplay.textContent = calcSEDisplay(data);
        if (onRecalc) onRecalc();
        touchDraft();
      }
      [sInp, cInp, axInp, vaInp, pdInp, addInp].forEach(function (i) {
        i.addEventListener('input', update);
      });

      var grid = UI.el('div', {
        style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:0.35rem;'
      }, [
        formField('S 球镜(D)', sInp),
        formField('C 柱镜(D)', cInp),
        formField('AX 轴位(°)', axInp),
        formField('VA 视力', vaInp),
        formField('PD(mm)', pdInp),
        formField('ADD 下加光(D)', addInp)
      ]);

      return UI.el('div', {
        style: 'background:' + (side === 'od' ? '#fff7e6' : '#e6f4ff') +
          ';border:1px solid ' + (side === 'od' ? '#ffd591' : '#91caff') +
          ';border-radius:6px;padding:0.6rem;'
      }, [
        UI.el('div', {
          style: 'font-weight:600;margin-bottom:0.4rem;color:' +
            (side === 'od' ? '#d46b08' : '#0958d9')
        }, label),
        grid,
        UI.el('div', {
          style: 'margin-top:0.5rem;padding:4px 8px;background:#fff;border-radius:4px;font-size:0.85rem;'
        }, ['🧮 SE 等效球镜：', seDisplay])
      ]);
    }
    function calcSEDisplay(eye) {
      if (!eye) return '—';
      var se = Prescription.calcSE(eye.S, eye.C);
      return se == null ? '—' : (se > 0 ? '+' : '') + se.toFixed(2);
    }

    // ====== 生物测量 Tab ======
    function buildBiometryCard() {
      var fields = [
        { k: 'flatK', label: 'Flat K (平K)', step: '0.25' },
        { k: 'steepK', label: 'Steep K (陡K)', step: '0.25' },
        { k: 'kAvg', label: 'K 平均', step: '0.25' },
        { k: 'eValue', label: 'E 值 (离心率)', step: '0.01' },
        { k: 'hvid', label: 'HVID 可见虹膜', step: '0.01' },
        { k: 'wtw', label: 'WTW 白到白', step: '0.01' },
        { k: 'pupilLight', label: '明瞳 (mm)', step: '0.1' },
        { k: 'pupilDark', label: '暗瞳 (mm)', step: '0.1' },
        { k: 'cct', label: 'CCT 角膜厚(μm)', step: '1' },
        { k: 'al', label: 'AL 眼轴长(mm)', step: '0.01' }
      ];
      if (!form.biometry) form.biometry = { od: {}, os: {}, IOP_od: null, IOP_os: null };
      if (!form.biometry.od) form.biometry.od = {};
      if (!form.biometry.os) form.biometry.os = {};

      function buildSide(side, title, bgColor) {
        var items = fields.map(function (f) {
          var inp = UI.el('input', {
            class: 'form-input', type: 'number', step: f.step,
            placeholder: f.label,
            value: valStr(form.biometry[side][f.k])
          });
          inp.addEventListener('input', function () {
            form.biometry[side][f.k] = numOrNull(this.value);
            touchDraft();
          });
          return formField(f.label, inp);
        });
        return UI.el('div', {
          style: 'background:' + bgColor + ';border-radius:6px;padding:0.6rem;border:1px solid #e0e0e0;'
        }, [
          UI.el('div', { style: 'font-weight:600;margin-bottom:0.4rem;' }, title),
          UI.el('div', {
            style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:0.35rem;'
          }, items)
        ]);
      }

      var od = buildSide('od', '右眼（OD）生物测量', '#fff7e6');
      var os = buildSide('os', '左眼（OS）生物测量', '#e6f4ff');

      // IOP 公共
      var iopOd = UI.el('input', {
        class: 'form-input', type: 'number', step: '0.5',
        value: valStr(form.biometry.IOP_od),
        placeholder: 'mmHg'
      });
      iopOd.addEventListener('input', function () { form.biometry.IOP_od = numOrNull(this.value); touchDraft(); });
      var iopOs = UI.el('input', {
        class: 'form-input', type: 'number', step: '0.5',
        value: valStr(form.biometry.IOP_os),
        placeholder: 'mmHg'
      });
      iopOs.addEventListener('input', function () { form.biometry.IOP_os = numOrNull(this.value); touchDraft(); });

      var sides = UI.el('div', {
        style: 'display:grid;grid-template-columns:1fr 1fr;gap:0.8rem;margin-bottom:0.6rem;'
      }, [od, os]);

      var iopRow = UI.el('div', {
        style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:0.5rem;'
      }, [
        formField('眼压 IOP OD (mmHg)', iopOd),
        formField('眼压 IOP OS (mmHg)', iopOs)
      ]);

      return UI.el('div', { class: 'card' }, [
        UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '📏 生物测量（10项 × 双眼 + 眼压）'),
        sides,
        iopRow
      ]);
    }

    // ====== OK 镜/RGP Tab ======
    function buildOKLensCard() {
      var fields = [
        { k: 'brand', label: '品牌', type: 'text' },
        { k: 'model', label: '型号', type: 'text' },
        { k: 'design', label: '设计（CRT/VST/...）', type: 'text' },
        { k: 'bc', label: 'BC 基弧 (mm)', step: '0.05' },
        { k: 'rzd', label: 'RZD 反转弧深 (mm)', step: '0.01' },
        { k: 'lza', label: 'LZA 着陆角 (°)', step: '0.1' },
        { k: 'oad', label: 'OAD 总直径 (mm)', step: '0.1' },
        { k: 'oz', label: 'OZ 光学区 (mm)', step: '0.1' },
        { k: 'lensPower', label: 'Lens Power (D)', step: '0.25' },
        { k: 'targetRx', label: 'Target Rx 目标 (D)', step: '0.25' },
        { k: 'centralStatus', label: '中央区状态', type: 'text' }
      ];
      if (!form.okLens) form.okLens = { od: {}, os: {} };
      if (!form.okLens.od) form.okLens.od = {};
      if (!form.okLens.os) form.okLens.os = {};

      function buildSide(side, title, bgColor) {
        var items = fields.map(function (f) {
          var inp;
          if (f.type === 'text') {
            inp = UI.el('input', {
              class: 'form-input', type: 'text',
              placeholder: f.label,
              value: valStr(form.okLens[side][f.k])
            });
          } else {
            inp = UI.el('input', {
              class: 'form-input', type: 'number', step: f.step || '0.01',
              placeholder: f.label,
              value: valStr(form.okLens[side][f.k])
            });
          }
          inp.addEventListener('input', function () {
            form.okLens[side][f.k] = f.type === 'text'
              ? (this.value == null ? null : String(this.value))
              : numOrNull(this.value);
            touchDraft();
          });
          return formField(f.label, inp);
        });
        return UI.el('div', {
          style: 'background:' + bgColor + ';border-radius:6px;padding:0.6rem;border:1px solid #e0e0e0;'
        }, [
          UI.el('div', { style: 'font-weight:600;margin-bottom:0.4rem;' }, title),
          UI.el('div', {
            style: 'display:grid;grid-template-columns:repeat(2,1fr);gap:0.35rem;'
          }, items)
        ]);
      }

      var od = buildSide('od', '右眼（OD）OK镜/RGP', '#fff7e6');
      var os = buildSide('os', '左眼（OS）OK镜/RGP', '#e6f4ff');

      var sides = UI.el('div', {
        style: 'display:grid;grid-template-columns:1fr 1fr;gap:0.8rem;'
      }, [od, os]);

      return UI.el('div', { class: 'card' }, [
        UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '💧 OK 镜/RGP 参数（11项 × 双眼）'),
        sides
      ]);
    }

    // ====== 复查日期 + 备注 ======
    var followUpInput = null;
    function buildFollowCard() {
      followUpInput = UI.el('input', {
        class: 'form-input', type: 'date',
        value: form.followUpAt
      });
      followUpInput.addEventListener('change', function () {
        form.followUpAt = this.value;
        touchDraft();
      });

      var remarkInput = UI.el('textarea', {
        class: 'form-input',
        style: 'min-height:80px;resize:vertical;',
        placeholder: '验光备注 / 镜片说明 / 注意事项'
      }, form.remark || '');
      remarkInput.addEventListener('input', function () {
        form.remark = this.value;
        touchDraft();
      });

      return UI.el('div', { class: 'card', style: 'margin-top:0.8rem;margin-bottom:0.8rem;' }, [
        UI.el('div', { class: 'section-title', style: 'margin-top:0;' }, '📅 复查 & 备注'),
        UI.el('div', {
          style: 'display:grid;grid-template-columns:1fr;gap:0.5rem;'
        }, [
          formField('复查日期（可手动调整）', followUpInput,
            '默认：电脑验光 3月 / 主观验光 1月 / 复光 2周 / OK镜 1周'),
          formField('备注', remarkInput)
        ])
      ]);
    }

    // ====== 动作按钮 ======
    function buildActions() {
      var saveBtn = UI.el('button', {
        class: 'btn btn-primary',
        style: 'padding:0.6rem 1.2rem;font-size:1rem;margin-right:0.5rem;',
        onclick: doSave
      }, '💾 保存处方');
      var discardBtn = UI.el('button', {
        class: 'btn',
        style: 'padding:0.5rem 1rem;margin-right:0.5rem;',
        onclick: function () {
          Prescription.clearDraft(draftId);
          UI.toast('草稿已清除', 'success');
        }
      }, '清除草稿');
      var cancelBtn = UI.el('button', {
        class: 'btn',
        style: 'padding:0.5rem 1rem;',
        onclick: function () { history.back(); }
      }, '取消');

      return UI.el('div', {
        style: 'display:flex;align-items:center;flex-wrap:wrap;gap:0.3rem;padding:0.6rem;' +
          'background:#fafafa;border-radius:8px;border:1px solid #eee;position:sticky;bottom:0;'
      }, [saveBtn, discardBtn, cancelBtn]);
    }

    function doSave() {
      if (!form.customerId) { UI.toast('请先选择客户', 'warning'); return; }
      if (!form.optometristId) { UI.toast('请选择验光师', 'warning'); return; }
      if (!form.type) { UI.toast('请选择验光类型', 'warning'); return; }

      // 组装 payload
      var payload = {
        customerId: form.customerId,
        optometristId: form.optometristId,
        type: form.type,
        date: form.date,
        od: form.od,
        os: form.os,
        pd: form.pd,
        add: form.add,
        biometry: form.biometry,
        okLens: form.okLens,
        followUpAt: form.followUpAt,
        remark: form.remark
      };

      var saved;
      try {
        if (isEdit) {
          var r = Prescription.update(form.id, payload);
          saved = r.record;
        } else {
          saved = Prescription.create(payload);
        }
      } catch (e) {
        UI.toast('保存失败：' + (e.message || e), 'danger');
        return;
      }

      // 清除草稿
      Prescription.clearDraft(draftId);
      UI.toast(isEdit ? '修改成功，版本已升级' : '验光处方已创建', 'success');

      // 跳转详情
      setTimeout(function () {
        global.location.hash = '#/optometry/detail/' + saved.id;
      }, 500);
    }
  };
})(typeof window !== 'undefined' ? window : this);

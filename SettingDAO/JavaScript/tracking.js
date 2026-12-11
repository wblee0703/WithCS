/* ==========================================================================
   Tracking - 장비 점검 일정 등록 작업 현황 / 정상화 미완료 추적 페이지
   데이터: [수정] 목록은 /api/tracking/works (서버 계산), 항목·레포트를 열 때 그 장비만 /api/equipment/detail
          (장비 1대 계산은 common.js 의 window.collectTrackingWorksFor)
   ========================================================================== */
(function () {
    const state = {
        status: '',  // '', progress, tracked, done (작업 예정/지연은 표시하지 않음)
        site: '',
        type: '',
        period: 30,  // 일 (0 = 전체) - 완료에만 적용 [수정] 처음에는 최근 1개월
        age: '',     // '', d2, d8, d31 - 진행중에만 적용
        keyword: ''
    };

    const AGE_MIN = { d2: 2, d8: 8, d31: 31 };

    // Tracking 완료: Tracking 진행 후 정상화 완료된 작업 (완료 상태 + 레포트 존재)
    const TRACKED_STATUS = { key: 'tracked', label: '정상화완료', color: '#a371f7' }; // [수정] 명칭 'Tracking 완료' → '정상화완료'
    // [추가] Tracking 현황 카드: Tracking 진행중(체크된 진행중/지연 작업) + 정상화 완료 작업
    const TRACKING_OVERVIEW = { key: 'tracking', label: 'Tracking 현황', color: '#d29922' };
    const isTrackingInProgress = (r) => !!(r.w.isFlagged && (r.w.status === 'progress' || r.w.status === 'overdue'));
    function matchesStatus(r, key) {
        if (key === TRACKING_OVERVIEW.key) return isTrackingInProgress(r) || r.vs === TRACKED_STATUS.key;
        return r.vs === key;
    }

    function statusInfo(key) {
        return key === 'tracked' ? TRACKED_STATUS : window.TRACKING_STATUS[key];
    }

    function esc(text) {
        return typeof escapeHtml === 'function' ? escapeHtml(text == null ? '' : String(text)) : String(text == null ? '' : text);
    }

    const custNameCache = new Map(); // render() 마다 초기화
    let lastBaseRows = [];  // 마지막 render() 결과 (상태 필터 적용 전)
    let lastWorkCount = 0;
    function equipDisplay(site, equipKey, models, modelAbbr) {
        const parts = equipKey.split('::');
        const name = parts[0];
        const serial = parts[1] || '';
        const model = models.find(m => m.name === name);
        const displayName = modelAbbr || ((model && model.abbr) ? model.abbr : name); // [수정] 서버 목록의 약어 우선
        let custName = parts[2] || '';
        if (!custName) {
            const ck = `${site}|${equipKey}`;
            if (!custNameCache.has(ck)) {
                const details = JSON.parse(localStorage.getItem(`details_${site}_${equipKey}`)) || {};
                custNameCache.set(ck, (details.setup && details.setup.custEquipName) || '');
            }
            custName = custNameCache.get(ck);
        }
        return { name: displayName, sub: custName || serial };
    }

    function fillSelect(selectEl, values, allLabel, current) {
        selectEl.innerHTML = `<option value="">${allLabel}</option>` +
            values.map(v => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(v)}</option>`).join('');
    }

    function daysFromToday(dateStr) {
        const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return Infinity;
        const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        const n = new Date();
        const t = new Date(n.getFullYear(), n.getMonth(), n.getDate());
        return Math.round((t - d) / 86400000); // [수정] 최근(지난 날짜) 기준, 향후는 사용하지 않음
    }

    // 사업장/구분/기간/경과/검색 필터 (상태 필터 제외 - 상태 카드 건수 계산용)
    // [수정] 사업장 필터는 사업장 구분(SEC, SKH 이천 등)으로
    function siteGroupOf(site) {
        return typeof window.getSiteGroupOfSite === 'function' ? window.getSiteGroupOfSite(site) : '기타사업장';
    }
    // [추가] 서버 목록은 사업장 구분을 함께 받음
    function groupOfWork(w) {
        return w.siteGroup || siteGroupOf(w.site);
    }

    // [추가] 로그인 계정의 사업장 구분 (소속 부서 기준 → 계정 사업장), 없으면 ''
    function accountSiteGroup() {
        const deptSite = typeof window.getSiteByDepartment === 'function' ? window.getSiteByDepartment(sessionStorage.getItem('userDepartment')) : '';
        if (deptSite) return deptSite;
        const raw = String(sessionStorage.getItem('userSite') || (window.currentUser && window.currentUser.site) || '').trim();
        if (!raw || ['전체', '구분없음', 'None', 'null'].includes(raw)) return '';
        try {
            if (localStorage.getItem(`site_meta_${raw}`)) return siteGroupOf(raw); // 사업장명이면 구분으로
        } catch (e) { }
        return raw;
    }
    let siteAutoDone = false; // [추가] 계정 사업장 자동 필터는 화면을 열 때 한 번만

    function passesBaseFilters(w, disp) {
        if (state.site && groupOfWork(w) !== state.site) return false;
        if (state.type && (w.parentLog.type || '') !== state.type) return false;
        if (state.period > 0 && w.status !== 'progress' && !w.isFlagged && daysFromToday(w.filterDate) > state.period) return false; // [수정] Tracking 진행중은 기간과 관계없이 표시
        if (state.age) {
            if (w.status !== 'progress' && w.status !== 'overdue') return false;
            if (w.days < AGE_MIN[state.age]) return false;
        }
        if (state.keyword) {
            const hay = [
                w.site, disp.name, disp.sub, w.equipKey, w.detailStr, w.parentLog.type,
                w.parentLog.content, w.lastLog.content, w.parentLog.memo, w.lastLog.memo,
                w.workers.join(' '), reportSearchText(getReport(w))
            ].join(' ').toLowerCase();
            if (!hay.includes(state.keyword)) return false;
        }
        return true;
    }

    function renderSummary(baseRows) {
        const el = document.getElementById('tracking-summary');
        if (!el) return;
        el.innerHTML = '';
        const S = window.TRACKING_STATUS;
        // [수정] '완료' 카드 → 'Tracking 현황' (Tracking 진행중 / 정상화 완료 건수를 함께 표시)
        const cards = [{ key: '', label: '전체', color: '#c9d1d9' }, TRACKING_OVERVIEW, S.progress, TRACKED_STATUS];
        cards.forEach(c => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'tracking-summary-card' + (state.status === c.key ? ' active' : '');
            card.style.setProperty('--lv-color', c.color);
            if (c.key === TRACKING_OVERVIEW.key) {
                const onCount = baseRows.filter(isTrackingInProgress).length;
                const closedCount = baseRows.filter(r => r.vs === TRACKED_STATUS.key).length;
                card.title = `Tracking 진행중 ${onCount}건 / 정상화 완료 ${closedCount}건`;
                card.innerHTML = `<span class="tracking-summary-label">${c.label}</span>` +
                    `<span class="tracking-summary-count tracking-summary-pair">` +
                    `<span style="color:${S.progress.color}">${onCount}</span><span class="tracking-summary-pair-sep">/</span>` +
                    `<span style="color:${TRACKED_STATUS.color}">${closedCount}</span></span>` +
                    `<span class="tracking-summary-sub">진행중 / 완료</span>`;
            } else {
                const count = c.key ? baseRows.filter(r => r.vs === c.key).length : baseRows.length;
                card.innerHTML = `<span class="tracking-summary-label">${c.label}</span><span class="tracking-summary-count">${count}</span>`;
            }
            card.dataset.key = c.key;
            card.onclick = () => {
                state.status = (state.status === c.key) ? '' : c.key;
                // 상태 카드는 이미 계산된 목록을 다시 거르기만 함 (전체 재계산 X)
                el.querySelectorAll('.tracking-summary-card').forEach(b => b.classList.toggle('active', b.dataset.key === state.status));
                renderRows();
            };
            el.appendChild(card);
        });
    }

    function elapsedCell(w) {
        if (w.status === 'progress' || w.status === 'overdue') {
            return `<span class="tracking-dday" style="color:${w.level.color}">D+${w.days}</span>`;
        }
        if (w.status === 'planned') {
            return `<span class="tracking-dday" style="color:var(--c-blue)">${w.days === 0 ? 'D-Day' : 'D-' + w.days}</span>`;
        }
        return `<span class="tracking-muted">${w.days > 0 ? `소요 ${w.days + 1}일` : '당일 완료'}</span>`;
    }

    function localTodayStr() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function render() {
        const tbody = document.getElementById('tracking-tbody');
        if (!tbody || typeof window.collectTrackingWorks !== 'function') return;

        // [추가] 목록은 서버 최신 데이터 + 레포트를 모두 받은 뒤 한 번에 표시
        //  (브라우저에 저장된 지난 데이터로 먼저 그렸다가 나중에 항목이 늘어나는 현상 방지)
        if (sessionStorage.getItem('isLoggedIn') === 'true' && (!worksReady || !reportsReady)) {
            if (!tbody.dataset.loading) {
                tbody.dataset.loading = '1';
                tbody.innerHTML = '<tr><td colspan="12" class="list-empty-msg">Tracking 목록을 불러오는 중입니다...</td></tr>';
                const summary = document.getElementById('tracking-summary');
                if (summary) summary.innerHTML = '';
            }
            return;
        }
        delete tbody.dataset.loading;

        // [수정] 목록은 서버에서 받은 Tracking 전용 목록 (수행된 작업만, 이미지·전체 데이터 없이)
        const works = serverWorks;
        custNameCache.clear();
        equipIdCache.clear();
        const models = JSON.parse(localStorage.getItem('equipment_models')) || [];

        // 필터 옵션 갱신
        const siteSel = document.getElementById('tracking-site-filter');
        const typeSel = document.getElementById('tracking-type-filter');
        const sites = [...new Set(works.map(w => groupOfWork(w)))].sort();
        const types = [...new Set(works.map(w => w.parentLog.type).filter(Boolean))].sort();
        // [추가] 처음 열 때 계정 사업장 구분으로 필터 (작업 목록을 받은 뒤 한 번만, 목록에 없으면 전체)
        if (!siteAutoDone && works.length) {
            siteAutoDone = true;
            const mine = accountSiteGroup();
            if (!state.site && mine && sites.includes(mine)) state.site = mine;
        }
        if (state.site && !sites.includes(state.site)) state.site = '';
        if (state.type && !types.includes(state.type)) state.type = '';
        if (siteSel) fillSelect(siteSel, sites, '전체 사업장', state.site);
        if (typeSel) fillSelect(typeSel, types, '전체 구분', state.type);

        const baseRows = works
            .map(w => {
                const report = getReport(w); // 행마다 1회만 조회 → 카드 필터 시 재조회 없음
                return { w, report, vs: (w.status === 'done' && report) ? 'tracked' : w.status, disp: equipDisplay(w.site, w.equipKey, models, w.modelAbbr) };
            })
            .filter(({ w, disp }) => passesBaseFilters(w, disp));
        // [추가] Tracking 진행중(체크된 작업)은 날짜와 관계없이 맨 위 (나머지 순서는 그대로)
        const isTrackingOn = (r) => (r.w.isFlagged && (r.w.status === 'progress' || r.w.status === 'overdue')) ? 1 : 0;
        baseRows.sort((a, b) => isTrackingOn(b) - isTrackingOn(a));
        lastBaseRows = baseRows;
        lastWorkCount = works.length;
        renderSummary(baseRows);
        renderRows();
        if (typeof window.fitTrackingListHeight === 'function') window.fitTrackingListHeight(); // [추가] 모바일 목록 높이
    }

    // [추가] 모바일(768px 이하): 관리 열을 경과 다음에 표시
    const trackingMobileQuery = window.matchMedia('(max-width: 768px)');

    // [수정] 모바일 열 순서: 상태·관리·작업일·장비·구분·증상·사업장·필요물품 …
    //  - 원래(PC) 순서: 상태·작업일·사업장·장비·구분·증상·필요물품·작업 수·담당자·고객사 담당자·조치 예정일·관리
    const TRACKING_MOBILE_ORDER = [0, 11, 1, 3, 4, 5, 2, 6, 7, 8, 9, 10];
    let trackingHeadCells = null; // 원래 순서의 제목·열 (처음 한 번 저장)
    let trackingCols = null;
    function orderTrackingCells(parent, cells, mobile) {
        if (!parent || !cells || cells.length !== TRACKING_MOBILE_ORDER.length) return;
        const order = mobile ? TRACKING_MOBILE_ORDER.map(i => cells[i]) : cells;
        if (order.every((c, i) => parent.children[i] === c)) return;
        order.forEach(c => parent.appendChild(c));
    }

    function placeTrackingActionsHeader() {
        const table = document.getElementById('tracking-table');
        if (!table) return;
        const headRow = table.querySelector('thead tr');
        const colgroup = table.querySelector('colgroup');
        if (headRow && !trackingHeadCells) trackingHeadCells = Array.from(headRow.children);
        if (colgroup && !trackingCols) trackingCols = Array.from(colgroup.children);
        const mobile = trackingMobileQuery.matches;
        orderTrackingCells(headRow, trackingHeadCells, mobile);
        orderTrackingCells(colgroup, trackingCols, mobile);
    }

    if (trackingMobileQuery.addEventListener) {
        trackingMobileQuery.addEventListener('change', () => { if (document.getElementById('tracking-tbody')) renderRows(); });
    }

    function renderRows() {
        const tbody = document.getElementById('tracking-tbody');
        if (!tbody) return;
        const baseRows = lastBaseRows;
        const rows = state.status ? baseRows.filter(r => matchesStatus(r, state.status)) : baseRows;
        const isLoggedIn = sessionStorage.getItem('isLoggedIn') === 'true';
        const userRole = sessionStorage.getItem('userRole');
        const isAdmin = isLoggedIn && (userRole === 'admin' || userRole === 'superadmin');

        tbody.innerHTML = '';
        if (rows.length === 0) {
            tbody.innerHTML = `<tr><td colspan="12" class="list-empty-msg">${lastWorkCount === 0 ? '등록된 작업이 없습니다.' : '조건에 맞는 작업이 없습니다.'}</td></tr>`;
            return;
        }

        const frag = document.createDocumentFragment();
        rows.forEach(({ w, vs, disp, report }) => {
            const st = statusInfo(vs);
            const tr = document.createElement('tr');
            tr.className = 'tracking-row';
            tr.style.setProperty('--lv-color', st.color);

            const symptom = report ? (report.symptom || '') : '';
            const parts = partsSummary(report);
            const custPerson = report ? (report.discussionPerson || '') : '';
            const dash = '<span class="tracking-muted">-</span>';
            // [수정] 'Tracking 체크' 문구는 표시하지 않음 (추가작업 예정 등만)
            const reason = (w.progressReason && w.progressReason !== 'Tracking 체크') ? `<div class="tracking-sub">${esc(w.progressReason)}</div>` : '';
            // 조치 예정일 (레포트 협의 사항) - 진행중인데 예정일이 지났으면 빨간색 강조
            const dueDate = report ? (report.dueDate || '') : '';
            const dueOverdue = dueDate && w.status === 'progress' && dueDate < localTodayStr();
            const dueCell = dueDate
                ? `<span${dueOverdue ? ' style="color:var(--c-red);font-weight:bold" title="조치 예정일 경과"' : ''}>${esc(dueDate)}</span>`
                : '<span class="tracking-muted">-</span>';
            tr.innerHTML = `
                <td class="tc"><div class="tracking-status-line"><span class="tracking-status" style="--st-color:${st.color}">${st.label}</span>${elapsedCell(w)}</div>${reason}</td>
                <td class="tc">${esc(w.baseDate || '-')}</td>
                <td class="tracking-nowrap tc" title="${esc(w.site)}">${esc(w.site)}</td>
                <td class="tracking-equip" title="${esc(w.equipKey)}"><div class="te-name">${esc(disp.name)}</div>${disp.sub ? `<div class="te-sub equip-serial">${esc(disp.sub)}</div>` : ''}</td>
                <td>${esc(w.parentLog.type || '-')}${w.detailStr ? `<div class="tracking-sub">${esc(w.detailStr)}</div>` : ''}</td>
                <td class="tracking-content" title="${esc(symptom)}">${symptom ? esc(symptom.split(/\r?\n/)[0]) : dash}</td>
                <td class="tracking-content" title="${esc(parts)}">${parts ? esc(parts) : dash}</td>
                <td class="text-center tc">${w.workCount || '-'}</td>
                <td class="tracking-nowrap tc" title="${esc(w.workers.join(', '))}">${esc(w.workers.join(', ') || '-')}</td>
                <td class="tracking-nowrap tc" title="${esc(custPerson)}">${custPerson ? esc(custPerson) : dash}</td>
                <td class="tc">${dueCell}</td>
                <td class="tc"></td>
            `;

            // 관리 버튼: 수행된 작업만 Tracking 등록(레포트 작성) / 레포트 / PDF / 정상화 완료
            if (w.kind === 'log') {
                const cell = tr.lastElementChild;
                const box = document.createElement('div');
                box.className = 'tracking-actions';
                const mkBtn = (cls, text, title, onClick, disabled) => {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = cls;
                    b.textContent = text;
                    b.title = title;
                    b.disabled = !!disabled;
                    b.onclick = (e) => { e.stopPropagation(); onClick(b); };
                    box.appendChild(b);
                    return b;
                };
                const loginTitle = '로그인 후 사용 가능합니다.';

                if (!w.isFlagged && report) {
                    // [수정] Tracking 완료 건의 [재등록]은 레포트 창 안에서 (목록에는 [레포트]만)
                } else if (!w.isFlagged) {
                    mkBtn('btn-tracking-open', '등록', // [수정] 명칭 'Tracking 등록' → '등록'
                        isLoggedIn ? 'Tracking 등록: 레포트를 작성하고 정상화 미완료 작업으로 Tracking 시작' : loginTitle,
                        () => openReportFromList(w, disp, 'register'), !isLoggedIn);
                }
                if (w.isFlagged || report) {
                    mkBtn(report ? 'btn-tracking-sub' : 'btn-tracking-sub warn', report ? '레포트' : '레포트 작성',
                        report ? `레포트 보기/수정/PDF 출력 (최종 수정 ${report.updatedAt} ${report.updatedBy})` : '이 작업의 Tracking 레포트가 아직 없습니다.',
                        () => openReportFromList(w, disp, 'edit'), !isLoggedIn);
                }
                // [수정] 정상화 완료 · 초기화는 레포트 창 안에서 (목록 관리 열에서는 삭제)
                void isAdmin;
                cell.appendChild(box);
            }

            tr.onclick = async () => {
                if (w.kind === 'log') {
                    // [수정] 클릭한 장비 데이터만 서버에서 받은 뒤 추가 작업 내역 열기
                    if (!(await ensureWorkDetail(w))) return;
                    if (typeof window.openExtraWorkHistoryModal === 'function') {
                        window.openExtraWorkHistoryModal(w.site, w.equipKey, w.familyId, { hideMove: true });
                    }
                } else if (typeof window.openEventDetailModal === 'function') {
                    window.openEventDetailModal(w.site, w.equipKey, w.openId, false);
                }
            };
            // [수정] 모바일: 상태·관리·작업일·장비·구분·증상·사업장 순
            if (trackingMobileQuery.matches) orderTrackingCells(tr, Array.from(tr.children), true);
            frag.appendChild(tr);
        });
        tbody.appendChild(frag);
        placeTrackingActionsHeader(); // [추가] 모바일이면 관리 제목·열 너비도 경과 다음으로
    }

    /* ----------------------------------------------------------------------
       Tracking 레포트 (작성 / 수정 / PDF)
       ---------------------------------------------------------------------- */
    const reports = new Map(); // key: `${equipId}|${familyId}`
    let reportCtx = null;      // 현재 모달에서 작업 중인 { w, disp, mode }

    // 장비 DB ID 캐시: getEquipmentDbId 는 호출마다 localStorage JSON 을 파싱하므로 장비별 1회만 계산 (render() 마다 초기화)
    const equipIdCache = new Map();
    function equipIdOf(w) {
        if (w.equipId) return w.equipId; // [추가] 서버 목록은 장비 ID 포함
        const ck = `${w.site}|${w.equipKey}`;
        if (!equipIdCache.has(ck)) {
            equipIdCache.set(ck, typeof window.getEquipmentDbId === 'function' ? window.getEquipmentDbId(w.site, w.equipKey) : `${w.site}::${w.equipKey}`);
        }
        return equipIdCache.get(ck);
    }

    function reportKey(w) {
        return `${equipIdOf(w)}|${w.familyId}`;
    }

    // 레포트 필요물품 요약 (물품명 x수량, 목록이 없으면 기존 비고 텍스트)
    function partsSummary(report) {
        if (!report) return '';
        const items = Array.isArray(report.partsItems) ? report.partsItems : [];
        if (items.length) return items.map(p => `${p.part || p.code || '-'} x${p.qty || 1}`).join(', ');
        return report.parts || '';
    }

    function reportSearchText(report) {
        if (!report) return '';
        return [report.symptom, partsSummary(report), report.discussionPerson].join(' ');
    }

    function getReport(w) {
        return w.kind === 'log' ? (reports.get(reportKey(w)) || null) : null;
    }

    // 레포트 로컬 캐시: 페이지 진입 시 첫 화면부터 'Tracking 완료' 구분이 바로 보이도록 (서버 응답 후 최신화)
    const REPORT_CACHE_KEY = 'tracking_reports_cache';
    function saveReportCache() {
        try { localStorage.setItem(REPORT_CACHE_KEY, JSON.stringify([...reports.values()])); } catch (e) { /* 용량 초과 등 무시 */ }
    }
    (function restoreReportCache() {
        if (sessionStorage.getItem('isLoggedIn') !== 'true') return;
        try {
            const list = JSON.parse(localStorage.getItem(REPORT_CACHE_KEY) || '[]');
            if (Array.isArray(list)) list.forEach(r => r && reports.set(`${r.equipId}|${r.familyId}`, r));
        } catch (e) { /* ignore */ }
    })();

    // 같은 순간에 여러 번 요청된 화면 갱신은 1회로 합침 (페이지 진입 시 중복 렌더링 방지)
    let renderQueued = false;
    function scheduleRender() {
        if (renderQueued) return;
        renderQueued = true;
        requestAnimationFrame(() => { renderQueued = false; render(); });
    }

    /* ----------------------------------------------------------------------
       [추가] Tracking 목록: 서버 전용 목록(/api/tracking/works)만 받음
       - 기간 필터(완료 작업)는 서버에서 적용, 진행중·Tracking 체크는 항상 포함
       - 항목·레포트를 열 때는 그 장비 데이터만 /api/equipment/detail 로 받음
       ---------------------------------------------------------------------- */
    let serverWorks = [];
    let worksReady = false;
    let worksSeq = 0;
    let worksInflight = null; // { days, promise } 같은 기간 요청이 진행 중이면 재사용 (페이지 진입 시 중복 요청 방지)
    function loadWorks(force) {
        if (sessionStorage.getItem('isLoggedIn') !== 'true' || !document.getElementById('tracking-tbody')) return Promise.resolve();
        const days = state.period || 0;
        if (!force && worksInflight && worksInflight.days === days) return worksInflight.promise;
        const seq = ++worksSeq;
        const promise = fetch(`/api/tracking/works?days=${encodeURIComponent(days)}`, { headers: { 'X-CSRFToken': getCookie('csrf_token') } })
            .then(res => res.json())
            .then(d => {
                if (seq !== worksSeq) return; // 그 사이 다시 요청한 경우 최신 요청만 반영
                if (d.status !== 'success') throw new Error(d.message || '목록 오류');
                serverWorks = (d.works || []).map(w => Object.assign(w, {
                    openId: w.familyId,
                    level: window.getTrackingAgeLevel(w.status === 'progress' ? w.days : 0),
                    detailStr: window.formatTrackingDetailType(w.parentLog),
                    contentSummary: window.summarizeTrackingContent(w.parentLog),
                    lastContentSummary: window.summarizeTrackingContent(w.lastLog)
                }));
                worksReady = true;
                scheduleRender();
            })
            .catch(err => {
                console.error('Failed to load tracking works:', err);
                if (seq === worksSeq && !worksReady) {
                    const tbody = document.getElementById('tracking-tbody');
                    if (tbody) tbody.innerHTML = '<tr><td colspan="12" class="list-empty-msg">Tracking 목록을 불러오지 못했습니다. 새로고침해 주세요.</td></tr>';
                }
            })
            .finally(() => {
                if (worksInflight && worksInflight.promise === promise) worksInflight = null;
            });
        worksInflight = { days, promise };
        return promise;
    }

    // 목록 다시 받기 (작업·Tracking 상태가 바뀐 뒤)
    function refreshList() {
        if (!document.getElementById('tracking-tbody')) return Promise.resolve();
        return loadWorks(true); // 저장 직후 상태를 받도록 항상 새로 요청
    }

    // 장비 1대 데이터 받기 → 브라우저 저장소의 최신 데이터로 해당 작업 다시 계산
    async function ensureWorkDetail(w) {
        const eid = w.equipId || equipIdOf(w);
        const r = typeof window.loadEquipmentDetail === 'function' ? await window.loadEquipmentDetail(eid) : null;
        if (!r) {
            alert('장비 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
            return null;
        }
        const fresh = typeof window.collectTrackingWorksFor === 'function'
            ? window.collectTrackingWorksFor(r.site, r.equipKey).find(x => x.kind === 'log' && String(x.familyId) === String(w.familyId))
            : null;
        return fresh ? Object.assign(fresh, { equipId: r.equipId, siteGroup: w.siteGroup, modelAbbr: w.modelAbbr }) : w;
    }

    async function openReportFromList(w, disp, mode) {
        const fresh = await ensureWorkDetail(w);
        if (!fresh) return;
        openReportModal(fresh, disp, mode);
    }

    let reportsLoading = null;
    let reportsLoadedAt = 0;
    let reportsReady = false; // [추가] 페이지 진입 후 레포트를 서버에서 한 번 받았는지 (목록 1회 표시용)
    function loadReports(force) {
        if (sessionStorage.getItem('isLoggedIn') !== 'true') return Promise.resolve();
        if (reportsLoading) return reportsLoading;                       // 진행 중인 요청 재사용
        if (!force && Date.now() - reportsLoadedAt < 3000) return Promise.resolve(); // 직전에 받았으면 생략
        reportsLoading = (async () => {
            try {
                const res = await fetch('/api/tracking/reports', { headers: { 'X-CSRFToken': getCookie('csrf_token') } });
                if (!res.ok) return;
                const data = await res.json();
                if (data.status !== 'success') return;
                const before = JSON.stringify([...reports.values()]);
                reports.clear();
                (data.reports || []).forEach(r => reports.set(`${r.equipId}|${r.familyId}`, r));
                reportsLoadedAt = Date.now();
                const after = JSON.stringify([...reports.values()]);
                if (after !== before) {   // 캐시와 달라진 경우에만 다시 그림
                    saveReportCache();
                    scheduleRender();
                }
                openPendingReport();
            } catch (e) {
                console.error('Failed to load tracking reports:', e);
            } finally {
                reportsLoading = null;
                if (!reportsReady) { // [추가] 첫 수신(실패 포함) 후 목록 표시
                    reportsReady = true;
                    scheduleRender();
                }
            }
        })();
        return reportsLoading;
    }

    function familyLogsOf(w) {
        const details = JSON.parse(localStorage.getItem(`details_${w.site}_${w.equipKey}`)) || {};
        const fid = String(w.familyId);
        return (details.logs || [])
            .filter(l => String(l.id) === fid || String(l.originalLogId || '') === fid)
            .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (Number(a.id) || 0) - (Number(b.id) || 0));
    }

    // 작업 이력/장비 정보에서 자동 입력되는 기본 정보
    function buildBasic(w, disp) {
        const details = JSON.parse(localStorage.getItem(`details_${w.site}_${w.equipKey}`)) || {};
        const setup = details.setup || {};
        const parts = w.equipKey.split('::');
        const loc = [setup.building, setup.floor, setup.detailLoc].filter(Boolean).join(' ');
        return {
            site: w.site,
            model: parts[0] || '',
            modelAbbr: disp.name,
            serial: parts[1] || '',
            custEquipName: parts[2] || setup.custEquipName || '',
            location: loc,
            startDate: w.startDate,
            type: w.parentLog.type || '',
            detailType: w.detailStr || '',
            content: w.parentLog.content || '',
            workers: w.workers.join(', ')
        };
    }

    const BASIC_FIELDS = [
        ['startDate', '최초 작업일'], ['site', '사업장'], ['location', '설치 위치'],
        ['modelAbbr', '장비'], ['serial', 'S/N'], ['custEquipName', '고객사 장비명'],
        ['workers', '작업자', true] // 작업 구분·세부 구분은 표시 안 함, 작업자는 맨 아래 줄 전체 너비
    ];

    /* ---------------- 필요물품 (물품 관리 항목 선택) ---------------- */
    let partsItems = []; // [{ id, code, part, spec, partno, qty }]

    // 드롭다운 표시: 약어(코드명, 없으면 물품명) + 규격
    function itemLabel(it) {
        const abbr = it.code || it.part || '';
        return `${abbr}${it.spec ? ` [${it.spec}]` : ''}`;
    }

    // 마우스 오버 시 전체 정보
    function itemTitle(it) {
        return [it.code && `코드명: ${it.code}`, it.part && `물품명: ${it.part}`, it.spec && `규격: ${it.spec}`, it.partno && `품번: ${it.partno}`]
            .filter(Boolean).join(' / ');
    }

    // 물품 관리 항목 전체 (구분 없이 한 목록, 현재 장비 적용 물품을 앞쪽에 정렬)
    function getPartCandidates(w) {
        const all = (JSON.parse(localStorage.getItem('admin_items')) || []).filter(ai => ai && (ai.part || ai.code));
        const models = JSON.parse(localStorage.getItem('equipment_models')) || [];
        const name = (w.equipKey.split('::')[0] || '').trim();
        const model = models.find(m => m.name === name || m.abbr === name);
        const targets = [name];
        if (model) { if (model.name) targets.push(model.name); if (model.abbr) targets.push(model.abbr); }
        const isMatch = ai => {
            const equips = String(ai.equip || '').split(',').map(e => e.trim()).filter(Boolean);
            return targets.some(t => equips.includes(t));
        };
        return all
            .map(ai => ({ ai, m: isMatch(ai) ? 0 : 1 }))
            .sort((a, b) => a.m - b.m || itemLabel(a.ai).localeCompare(itemLabel(b.ai)))
            .map(x => x.ai);
    }

    /* 검색 + 선택 콤보박스 */
    const PARTS_LIST_LIMIT = 300;
    let partsSelectedId = '';
    let partsFiltered = [];
    let partsActiveIdx = -1;

    function partsListEl() { return document.getElementById('tracking-parts-list'); }
    function partsInputEl() { return document.getElementById('tracking-parts-input'); }

    function renderPartsList() {
        const list = partsListEl();
        const input = partsInputEl();
        if (!list || !input || !reportCtx) return;
        const kw = partsSelectedId ? '' : input.value.trim().toLowerCase();
        const all = getPartCandidates(reportCtx.w);
        partsFiltered = kw
            ? all.filter(ai => [ai.code, ai.part, ai.spec, ai.partno, ai.detailType].join(' ').toLowerCase().includes(kw))
            : all;
        if (partsActiveIdx >= partsFiltered.length) partsActiveIdx = partsFiltered.length - 1;

        if (partsFiltered.length === 0) {
            list.innerHTML = `<li class="tracking-parts-option empty">${all.length === 0 ? '물품 관리에 등록된 물품이 없습니다.' : '검색 결과가 없습니다.'}</li>`;
            return;
        }
        const shown = partsFiltered.slice(0, PARTS_LIST_LIMIT);
        list.innerHTML = shown.map((ai, i) => `
            <li class="tracking-parts-option${i === partsActiveIdx ? ' active' : ''}${String(ai.id) === partsSelectedId ? ' selected' : ''}" data-idx="${i}" title="${esc(itemTitle(ai))}">
                <span class="abbr">${esc(ai.code || ai.part || '')}</span>${ai.spec ? `<span class="spec">${esc(ai.spec)}</span>` : ''}
            </li>`).join('') +
            (partsFiltered.length > PARTS_LIST_LIMIT
                ? `<li class="tracking-parts-option empty">외 ${partsFiltered.length - PARTS_LIST_LIMIT}개 — 검색어를 입력해 좁혀주세요.</li>`
                : '');
        const activeEl = list.querySelector('.tracking-parts-option.active');
        if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
    }

    function openPartsList() {
        const list = partsListEl();
        if (!list) return;
        list.hidden = false;
        renderPartsList();
    }

    function closePartsList() {
        const list = partsListEl();
        if (list) list.hidden = true;
        partsActiveIdx = -1;
    }

    function choosePart(idx) {
        const ai = partsFiltered[idx];
        if (!ai) return;
        partsSelectedId = String(ai.id);
        partsInputEl().value = itemLabel(ai);
        closePartsList();
        const qty = document.getElementById('tracking-parts-qty');
        if (qty) { qty.focus(); qty.select(); }
    }

    function resetPartsPicker() {
        partsSelectedId = '';
        partsActiveIdx = -1;
        const input = partsInputEl();
        if (input) input.value = '';
        closePartsList();
    }

    function renderPartsTable() {
        const tbody = document.getElementById('tracking-parts-tbody');
        if (!tbody) return;
        // [수정] 빈 안내는 표 아래 캡션으로 (colspan 행이 숨긴 열 수만큼 빈 열을 만들어 모바일에서 제목이 어긋나던 문제)
        const table = tbody.closest('table');
        let cap = table ? table.querySelector('caption.tracking-parts-empty') : null;
        if (table && !cap) {
            cap = document.createElement('caption');
            cap.className = 'tracking-parts-empty';
            cap.textContent = '추가된 물품이 없습니다.';
            table.insertBefore(cap, table.firstChild);
        }
        if (cap) cap.style.display = partsItems.length === 0 ? '' : 'none';
        if (partsItems.length === 0) {
            tbody.innerHTML = '';
            return;
        }
        tbody.innerHTML = partsItems.map((it, i) => `
            <tr>
                <td class="c">${i + 1}</td>
                <td>${esc(it.code || '-')}</td>
                <td>${esc(it.part || '-')}</td>
                <td>${esc(it.spec || '-')}</td>
                <td>${esc(it.partno || '-')}</td>
                <td><input type="number" class="input-dark tracking-parts-qty-input" data-idx="${i}" value="${it.qty}" min="1" max="9999"></td>
                <td class="c"><button type="button" class="tracking-parts-del" data-idx="${i}" title="삭제">✕</button></td>
            </tr>`).join('');
        tbody.querySelectorAll('.tracking-parts-qty-input').forEach(inp => {
            inp.addEventListener('change', () => {
                const q = Math.max(1, Math.min(9999, parseInt(inp.value, 10) || 1));
                inp.value = q;
                partsItems[Number(inp.dataset.idx)].qty = q;
            });
        });
        tbody.querySelectorAll('.tracking-parts-del').forEach(btn => {
            btn.addEventListener('click', () => {
                partsItems.splice(Number(btn.dataset.idx), 1);
                reportDirty = true; // [추가]
                renderPartsTable();
            });
        });
    }

    function addSelectedPart() {
        const qtyEl = document.getElementById('tracking-parts-qty');
        if (!partsSelectedId) {
            alert('추가할 물품을 목록에서 선택해주세요.');
            const input = partsInputEl();
            if (input) input.focus();
            return;
        }
        const ai = (JSON.parse(localStorage.getItem('admin_items')) || []).find(x => String(x.id) === partsSelectedId);
        if (!ai) return;
        const qty = Math.max(1, Math.min(9999, parseInt(qtyEl.value, 10) || 1));
        const exist = partsItems.find(p => String(p.id) === String(ai.id));
        if (exist) {
            exist.qty = Math.min(9999, exist.qty + qty);
        } else {
            partsItems.push({ id: String(ai.id), code: ai.code || '', part: ai.part || '', spec: ai.spec || '', partno: ai.partno || '', qty });
        }
        qtyEl.value = 1;
        reportDirty = true; // [추가]
        resetPartsPicker();
        renderPartsTable();
        const input = partsInputEl();
        if (input) input.focus();
    }

    // 같은 작업 패밀리(최초 작업 + 추가작업) 로그를 날짜순으로 반환
    function getFamilyLogs(w) {
        const fid = String(w.familyId || (w.parentLog && w.parentLog.id) || '');
        let logs = [];
        try {
            const details = JSON.parse(localStorage.getItem(`details_${w.site}_${w.equipKey}`)) || {};
            logs = Array.isArray(details.logs) ? details.logs : [];
        } catch (e) { logs = []; }
        const fam = fid ? logs.filter(l => String(l.id) === fid || String(l.originalLogId || '') === fid) : [];
        if (fam.length === 0 && w.parentLog) fam.push(w.parentLog);
        return fam.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (Number(a.id) || 0) - (Number(b.id) || 0));
    }

    const FINAL_IDS = ['tracking-report-final-symptom', 'tracking-report-final-cause', 'tracking-report-final-action'];

    function openReportModal(w, disp, mode, onSaved) {
        const modal = document.getElementById('tracking-report-modal');
        if (!modal) return;
        const report = getReport(w);
        const basic = buildBasic(w, disp);
        reportCtx = { w, disp, mode, onSaved }; // [추가] onSaved: 저장(·Tracking 시작) 후 호출 (작업 상세 정보 버튼 갱신용)
        reportDirty = false; // [추가] 방금 연 창은 저장할 내용 없음

        document.getElementById('tracking-report-title').textContent =
            mode === 'register' ? 'Tracking 등록 - 레포트 작성' : 'Tracking 레포트';

        document.getElementById('tracking-report-basic').innerHTML =
            BASIC_FIELDS.map(([k, label, wide]) => `
                <div class="tracking-report-item${wide ? ' wide' : ''}">
                    <span class="k">${label}</span><span class="v">${esc(basic[k] === '' || basic[k] == null ? '-' : basic[k])}</span>
                </div>`).join('');

        renderReportLogs(w); // 하단 작업 이력 (접힌 상태)

        // 작업 이력(최초 작업 + 추가작업)의 증상/원인/조치사항을 레포트 칸에 맞춰 넣음
        //  - 증상 → 증상, 원인 → 추정 원인, 조치사항 → 조치사항
        //  - 여러 작업에 기록이 있으면 [작업일] 을 붙여 날짜순으로 이어 씀
        //  - 증상 기록이 하나도 없으면(내용으로만 입력) 작업 메모를 증상 기본값으로 사용
        //  - 이미 저장된 레포트는 비어 있는 칸만 작업 이력으로 채움
        const famLogs = getFamilyLogs(w);
        const joinField = (key) => {
            const entries = famLogs
                .map(l => ({ date: l.date || '', text: String(l[key] || '').trim() }))
                .filter(e => e.text);
            if (entries.length <= 1) return entries.length ? entries[0].text : '';
            return entries.map(e => `[${e.date || '-'}]\n${e.text}`).join('\n\n');
        };
        const histSymptom = joinField('symptom');
        const defaultSymptom = histSymptom || joinField('memo');
        const defaultCause = joinField('cause');
        const defaultAction = joinField('action');
        const pick = (saved, fallback) => (String(saved || '').trim() ? saved : fallback);
        document.getElementById('tracking-report-symptom').value = report ? pick(report.symptom, histSymptom) : defaultSymptom;
        document.getElementById('tracking-report-cause').value = report ? pick(report.cause, defaultCause) : defaultCause;
        document.getElementById('tracking-report-action').value = report ? pick(report.action, defaultAction) : defaultAction;
        // 최종 확인 상황 (정상화 완료 시 입력한 최종 증상/원인/조치사항, 레포트에서도 수정 가능)
        document.getElementById('tracking-report-final-symptom').value = report ? (report.finalSymptom || '') : '';
        document.getElementById('tracking-report-final-cause').value = report ? (report.finalCause || '') : '';
        document.getElementById('tracking-report-final-action').value = report ? (report.finalAction || '') : '';
        // 정상화 완료로 최종 내용이 입력되기 전까지는 비활성화
        const finalReady = !!(report && (report.closedAt || report.finalSymptom || report.finalCause || report.finalAction));
        FINAL_IDS.forEach(id => {
            const el = document.getElementById(id);
            if (!el.dataset.ph) el.dataset.ph = el.placeholder; // 원래 안내 문구 보관
            el.disabled = !finalReady;
            el.placeholder = finalReady ? (el.dataset.ph || el.placeholder) : '정상화 완료 시 입력됩니다.';
        });
        // 모바일: 정상화 완료 전에는 최종 확인 상황 숨김 (CSS 에서 처리)
        const splitEl = document.getElementById('tracking-report-split');
        if (splitEl) splitEl.classList.toggle('final-pending', !finalReady);
        document.getElementById('tracking-report-final-meta').textContent = finalReady
            ? (report.closedAt ? `정상화 완료 ${report.closedAt} · ${report.closedBy || '-'}` : '')
            : '정상화 완료 후 입력 가능';
        document.getElementById('tracking-report-discussion-person').value = report ? (report.discussionPerson || '') : '';
        document.getElementById('tracking-report-due-date').value = report ? (report.dueDate || '') : '';
        partsItems = report && Array.isArray(report.partsItems) ? report.partsItems.map(p => Object.assign({}, p)) : [];
        document.getElementById('tracking-parts-qty').value = 1;
        resetPartsPicker();
        renderPartsTable();
        document.getElementById('tracking-report-discussion').value = report ? report.discussion : '';
        document.getElementById('tracking-report-meta').textContent = report
            ? `작성: ${report.createdBy || '-'} (${report.createdAt}) · 최종 수정: ${report.updatedBy || '-'} (${report.updatedAt})`
            : '';

        const saveBtn = document.getElementById('btn-tracking-report-save');
        saveBtn.textContent = mode === 'register' ? '저장 후 Tracking 시작' : '저장';
        saveBtn.disabled = false;
        document.getElementById('btn-tracking-report-pdf').disabled = false;
        // [정상화 완료] 버튼: Tracking 진행중(체크됨)인 작업에서만 표시
        const closeWorkBtn = document.getElementById('btn-tracking-report-close-work');
        if (closeWorkBtn) {
            closeWorkBtn.style.display = (mode !== 'register' && w.isFlagged) ? '' : 'none';
            closeWorkBtn.disabled = false;
        }

        modal.style.display = 'flex';
        applyReportEditState(); // [추가] 작성된 레포트는 잠금 / [수정] 중이면 남은 시간
        refreshReportEditState(w); // [추가] 다른 사람이 [수정]을 눌렀는지 서버에서 최신 상태 확인
        autoGrowReportTextareas();
        requestAnimationFrame(autoGrowReportTextareas); // 모달 레이아웃 반영 후 한 번 더
        if (!reportCtx || !reportCtx.locked) document.getElementById('tracking-report-symptom').focus();
    }

    /* ----------------------------------------------------------------------
       [추가] 레포트 단계
       - Tracking 등록(레포트 작성): 모든 계정
       - 작성된 레포트: 잠김, [수정](관리자 이상) + [정상화 완료]
       - [수정] 후 30분: 누구나 수정 가능, [저장] + [수정완료 (남은 시간)], [정상화 완료] 숨김
       - [수정완료]: 저장 후 잠금 / 30분이 지나면 자동 저장 후 잠금
       ---------------------------------------------------------------------- */
    let reportEditTimer = null;

    // [수정] [수정]·[정상화 완료]: 해당 사업장 관리자만 (최종관리자는 전체). 가능하면 '', 아니면 안내 문구
    function trackingDeniedReason(w, what) {
        if (!w || typeof window.getSiteManageDeniedReason !== 'function') return '';
        return window.getSiteManageDeniedReason(window.getSiteGroupOfSite(w.site), what);
    }

    function reportEditRemain(report) {
        const sec = Math.max(0, Math.floor((((report && report.editUntilMs) || 0) - Date.now()) / 1000));
        return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    }

    function setReportLocked(locked) {
        const modal = document.getElementById('tracking-report-modal');
        if (!modal) return;
        modal.classList.toggle('tr-locked', locked);
        modal.querySelectorAll('.modal-body input, .modal-body textarea, .modal-body select, .modal-body button').forEach(el => {
            if (el.id === 'btn-tracking-report-logs-toggle') return; // 작업 이력 펼치기/접기는 잠금과 무관하게 항상 사용
            if (locked) {
                if (el.dataset.trLock) return;
                el.dataset.trLock = '1';
                if (el.tagName === 'BUTTON' || el.tagName === 'SELECT') {
                    el.dataset.trPrevDis = el.disabled ? '1' : '';
                    el.disabled = true;
                } else {
                    el.dataset.trPrevRo = el.readOnly ? '1' : '';
                    el.readOnly = true;
                }
            } else if (el.dataset.trLock) {
                if ('trPrevDis' in el.dataset) el.disabled = el.dataset.trPrevDis === '1';
                if ('trPrevRo' in el.dataset) el.readOnly = el.dataset.trPrevRo === '1';
                delete el.dataset.trLock; delete el.dataset.trPrevDis; delete el.dataset.trPrevRo;
            }
        });
    }

    function applyReportEditState() {
        if (!reportCtx) return;
        const { w, mode } = reportCtx;
        const report = getReport(w);
        const editing = !!(report && report.editUntilMs && report.editUntilMs > Date.now());
        const locked = !!report && mode !== 'register' && !editing;
        reportCtx.locked = locked;
        reportCtx.editing = editing;
        setReportLocked(locked);
        const modalEl = document.getElementById('tracking-report-modal');
        if (modalEl) modalEl.classList.toggle('tr-editing', editing); // [추가] 모바일: 수정 중에는 PDF·이미지 버튼 숨김 (CSS)

        const show = (id, on) => { const el = document.getElementById(id); if (el) el.style.display = on ? '' : 'none'; };
        const saveBtn = document.getElementById('btn-tracking-report-save');
        const editBtn = document.getElementById('btn-tracking-report-edit');
        const doneBtn = document.getElementById('btn-tracking-report-edit-done');
        const closeWorkBtn = document.getElementById('btn-tracking-report-close-work');
        // [추가] 3단계(정상화 완료 = 레포트 있음 + Tracking 해제): [수정] 대신 [재등록]
        const closedStage = !!report && !w.isFlagged && mode !== 'register' && !editing;
        show('btn-tracking-report-save', !locked);
        show('btn-tracking-report-edit', locked && !closedStage);
        show('btn-tracking-report-reregister', closedStage);
        // [추가] 초기화(관리자): 수정 왼쪽, 수정 중에는 숨김
        show('btn-tracking-report-reset', sessionStorage.getItem('userRole') === 'superadmin' && mode !== 'register' && !editing && (!!report || w.isFlagged)); // [수정] 최종 관리자만
        show('btn-tracking-report-edit-done', editing);
        if (closeWorkBtn && editing) closeWorkBtn.style.display = 'none'; // 수정 중에는 정상화 완료 숨김
        else if (closeWorkBtn) closeWorkBtn.style.display = (mode !== 'register' && w.isFlagged) ? '' : 'none';
        if (editBtn) {
            const denied = trackingDeniedReason(w, '[수정]');
            editBtn.disabled = !!denied;
            editBtn.classList.toggle('tr-btn-locked', !!denied);
            editBtn.title = denied || '30분 동안 레포트 수정 (그 동안은 일반 계정도 수정 가능)';
        }
        if (closeWorkBtn) {
            // [추가] 정상화 완료: 해당 사업장 관리자만
            const denied = trackingDeniedReason(w, '정상화 완료');
            closeWorkBtn.disabled = !!denied;
            closeWorkBtn.classList.toggle('tr-btn-locked', !!denied);
            closeWorkBtn.title = denied || '';
        }
        if (saveBtn) saveBtn.title = editing ? '저장 (수정은 계속, 끝내려면 [수정완료])' : '';
        if (doneBtn) {
            doneBtn.disabled = false;
            doneBtn.textContent = `수정완료 (${reportEditRemain(report)})`;
            doneBtn.title = `수정한 내용을 저장하고 수정을 마칩니다.${report && report.editBy ? ` ([수정]: ${report.editBy})` : ''}`;
        }
        if (reportEditTimer) { clearInterval(reportEditTimer); reportEditTimer = null; }
        if (editing) {
            reportEditTimer = setInterval(() => {
                if (!reportCtx) { clearInterval(reportEditTimer); reportEditTimer = null; return; }
                const r = getReport(reportCtx.w);
                if (!r || !r.editUntilMs || r.editUntilMs - Date.now() <= 5000) { // 서버 종료 5초 전에 자동 저장
                    clearInterval(reportEditTimer); reportEditTimer = null;
                    finishReportEdit(true); // 30분 지남: 자동 저장 후 잠금
                    return;
                }
                if (doneBtn) doneBtn.textContent = `수정완료 (${reportEditRemain(r)})`;
            }, 1000);
        }
    }

    // [추가] 창을 열 때 서버의 최신 레포트로 수정 가능 시간 반영 (다른 계정이 [수정]을 누른 경우)
    async function refreshReportEditState(w) {
        try {
            const res = await fetch(`/api/tracking/report?equipId=${encodeURIComponent(equipIdOf(w))}&familyId=${encodeURIComponent(String(w.familyId))}`,
                { headers: { 'X-CSRFToken': getCookie('csrf_token') } });
            const d = await res.json().catch(() => ({}));
            if (!res.ok || d.status !== 'success' || !d.report) return;
            const old = getReport(w);
            reports.set(`${d.report.equipId}|${d.report.familyId}`, d.report);
            saveReportCache();
            if (reportCtx && reportCtx.w === w && (!old || (old.editUntilMs || 0) !== (d.report.editUntilMs || 0))) applyReportEditState();
        } catch (e) { /* 네트워크 오류 시 캐시 상태 유지 */ }
    }

    async function reportEditRequest(action) {
        const { w } = reportCtx;
        const res = await fetch('/api/tracking/report/edit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrf_token') },
            body: JSON.stringify({ equipId: equipIdOf(w), familyId: String(w.familyId), action })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.status !== 'success') throw new Error(data.message || `HTTP ${res.status}`);
        reports.set(`${data.report.equipId}|${data.report.familyId}`, data.report);
        saveReportCache();
        return data.report;
    }

    async function startReportEdit() {
        if (!reportCtx) return;
        const denied = trackingDeniedReason(reportCtx.w, '[수정]');
        if (denied) { alert(denied); return; }
        try {
            await reportEditRequest('start');
        } catch (e) {
            alert('수정을 시작하지 못했습니다: ' + e.message);
            return;
        }
        applyReportEditState();
        render();
        alert('지금부터 30분 동안 레포트를 수정할 수 있습니다. (그 동안은 일반 계정도 수정 가능)\n다 고친 뒤 [수정완료]를 누르면 저장되고 수정이 끝납니다.\n(30분이 지나면 자동으로 저장하고 수정을 마칩니다.)');
    }

    // [수정] 직접 [수정완료]: 선택 창 [저장 후 수정완료] / [저장 안 하고 수정완료] / [취소]
    async function finishReportEdit(auto) {
        if (!reportCtx || !reportCtx.editing) return;
        if (!auto) {
            const message = '수정을 마칩니다.\n저장하지 않으면 마지막으로 저장한 내용으로 돌아갑니다.';
            const choice = typeof window.showEditDoneChoice === 'function'
                ? await window.showEditDoneChoice({ title: '수정완료', message, dirty: reportDirty })
                : (confirm('수정한 내용을 저장하고 수정을 마칩니다.\n수정완료 하시겠습니까?') ? 'save' : '');
            if (!choice || !reportCtx || !reportCtx.editing) return;
            if (choice === 'discard') { await discardReportEdit(); return; }
        }
        const doneBtn = document.getElementById('btn-tracking-report-edit-done');
        if (doneBtn) doneBtn.disabled = true;
        // 시간이 지나 서버가 저장을 거부하지 않도록 남은 시간이 있을 때 먼저 저장
        const saved = await saveReport({ keepOpen: true, force: true });
        if (!saved) {
            if (doneBtn) doneBtn.disabled = false;
            if (auto) alert('수정 시간(30분)이 지났지만 저장하지 못했습니다.');
        }
        try { await reportEditRequest('end'); } catch (e) { console.error(e); }
        applyReportEditState();
        render();
        if (saved) showReportToast(auto ? '수정 시간(30분)이 지나 저장하고 수정을 마쳤습니다.' : '수정이 완료되었습니다.');
    }

    // [추가] 저장 안 하고 수정완료: 수정을 끝내고 마지막으로 저장한 레포트 내용으로 다시 표시
    async function discardReportEdit() {
        if (!reportCtx) return;
        const doneBtn = document.getElementById('btn-tracking-report-edit-done');
        if (doneBtn) doneBtn.disabled = true;
        try {
            await reportEditRequest('end'); // 서버의 저장된 레포트로 캐시도 갱신
        } catch (e) {
            if (doneBtn) doneBtn.disabled = false;
            alert('수정을 마치지 못했습니다: ' + e.message);
            return;
        }
        if (!reportCtx) return;
        const { w, disp, mode, onSaved } = reportCtx;
        openReportModal(w, disp, mode, onSaved); // 저장된 내용으로 다시 채움 (레포트 다시 잠금)
        render();
        showReportToast('저장하지 않고 수정을 마쳤습니다.');
    }

    function closeReportModalEdit() {
        if (reportEditTimer) { clearInterval(reportEditTimer); reportEditTimer = null; }
        setReportLocked(false);
    }

    // [추가] 증상·조치 사항 입력칸: 내용이 많아지면 글자에 맞춰 높이 자동 확장 (최소 높이는 rows=3 유지)
    const AUTO_GROW_IDS = ['tracking-report-symptom', 'tracking-report-cause', 'tracking-report-action',
        'tracking-report-final-symptom', 'tracking-report-final-cause', 'tracking-report-final-action', 'tracking-report-discussion'];
    function autoGrowTextarea(el) {
        if (!el || el.getClientRects().length === 0) return;
        el.style.height = 'auto';
        const border = el.offsetHeight - el.clientHeight;
        el.style.height = (el.scrollHeight + border) + 'px';
    }
    function autoGrowReportTextareas() {
        AUTO_GROW_IDS.forEach(id => autoGrowTextarea(document.getElementById(id)));
    }
    document.addEventListener('input', (e) => {
        if (e.target && AUTO_GROW_IDS.includes(e.target.id)) autoGrowTextarea(e.target);
    });

    function closeReportModal() {
        const modal = document.getElementById('tracking-report-modal');
        if (modal) modal.style.display = 'none';
        closeReportModalEdit(); // [추가] 수정 가능 시간은 서버에 남고, 화면 타이머만 정리
        reportDirty = false;
        reportCtx = null;
    }

    // [추가] 저장하지 않은 수정 내용 표시 → 뒤로가기로 닫을 때 저장 여부 확인 (common.js)
    //  - 창을 열 때·저장에 성공하면 초기화, 직접 입력·필요물품 추가/삭제/수량 변경 시 표시
    let reportDirty = false;
    const markReportDirty = (e) => {
        const t = e.target;
        if (!reportCtx || !t || !t.closest || !t.closest('#tracking-report-modal .modal-body')) return;
        if (t.id === 'tracking-parts-input' || t.id === 'tracking-parts-qty') return; // 물품 검색·추가 전 수량은 제외
        reportDirty = true;
    };
    document.addEventListener('input', markReportDirty);
    document.addEventListener('change', markReportDirty);
    window.modalCloseGuards = window.modalCloseGuards || {};
    window.modalCloseGuards['tracking-report-modal'] = {
        name: 'Tracking 레포트',
        isDirty: () => !!(reportCtx && reportDirty && !reportCtx.locked),
        save: async () => !!(await saveReport({ keepOpen: true })),
        close: closeReportModal
    };

    // 저장 성공 시 저장된 레포트 반환, 실패 시 null
    // opts.keepOpen: 저장 후 레포트 창 유지 (PDF 출력용)
    async function saveReport(opts = {}) {
        if (!reportCtx) return null;
        if (reportCtx.locked) return getReport(reportCtx.w); // [추가] 잠긴 레포트는 저장 없이 그대로 사용
        const keepOpen = opts && opts.keepOpen === true;
        const { w, disp, mode } = reportCtx;
        const val = id => document.getElementById(id).value.trim();
        const body = {
            equipId: equipIdOf(w),
            familyId: String(w.familyId),
            siteName: w.site,
            equipKey: w.equipKey,
            symptom: val('tracking-report-symptom'),
            cause: val('tracking-report-cause'),
            action: val('tracking-report-action'),
            partsItems: partsItems,
            discussion: val('tracking-report-discussion'),
            discussionPerson: val('tracking-report-discussion-person'),
            dueDate: val('tracking-report-due-date'),
            basic: buildBasic(w, disp)
        };
        // 최종 확인 상황: 활성화(정상화 완료 이후)된 경우에만 저장
        if (!document.getElementById('tracking-report-final-symptom').disabled) {
            body.finalSymptom = val('tracking-report-final-symptom');
            body.finalCause = val('tracking-report-final-cause');
            body.finalAction = val('tracking-report-final-action');
        }
        if (!body.symptom) {
            alert('증상을 입력해주세요.');
            document.getElementById('tracking-report-symptom').focus();
            return null;
        }

        const saveBtn = document.getElementById('btn-tracking-report-save');
        const pdfBtn = document.getElementById('btn-tracking-report-pdf');
        saveBtn.disabled = true;
        if (pdfBtn) pdfBtn.disabled = true;
        const unlock = () => { saveBtn.disabled = false; if (pdfBtn) pdfBtn.disabled = false; };
        try {
            const res = await fetch('/api/tracking/report', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrf_token') },
                body: JSON.stringify(body)
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.status !== 'success') {
                alert(data.message || `레포트 저장에 실패했습니다. (HTTP ${res.status})`);
                unlock();
                return null;
            }
            reports.set(`${data.report.equipId}|${data.report.familyId}`, data.report);
            saveReportCache();
            reportDirty = false; // [추가] 저장 완료 → 저장할 내용 없음

            if (mode === 'register' && !w.isFlagged) {
                const ok = await window.setTrackingFlag(w.site, w.equipKey, w.familyId, true);
                if (!ok) {
                    alert('레포트는 저장되었지만 Tracking 등록에 실패했습니다. 다시 시도해주세요.');
                    unlock();
                    refreshList();
                    return null;
                }
                w.isFlagged = true;
            }
            if (typeof window.addSystemLog === 'function') {
                window.addSystemLog('UPDATE_TRACKING_REPORT', w.equipKey, `Tracking 레포트 ${mode === 'register' ? '작성' : '수정'} (LogID: ${w.familyId})`);
            }

            const onSaved = reportCtx && reportCtx.onSaved; // [추가] 창을 닫기 전에 보관
            if (keepOpen) {
                // 창 유지: 이후 저장은 수정 모드로
                reportCtx.mode = 'edit';
                document.getElementById('tracking-report-title').textContent = 'Tracking 레포트';
                saveBtn.textContent = '저장';
                const r = data.report;
                document.getElementById('tracking-report-meta').textContent =
                    `작성: ${r.createdBy || '-'} (${r.createdAt}) · 최종 수정: ${r.updatedBy || '-'} (${r.updatedAt})`;
                unlock();
            } else {
                closeReportModal();
            }
            refreshList(); // [수정] 저장 후 목록 다시 받기 (Tracking 등록 등 상태 반영)
            if (reportCtx) applyReportEditState(); // [추가] 등록 직후 잠금 등 단계 반영
            if (typeof onSaved === 'function') {
                try { onSaved(data.report, mode === 'register'); } catch (e) { console.error(e); }
            }
            return data.report;
        } catch (e) {
            console.error('Failed to save tracking report:', e);
            alert('서버와의 통신에 실패했습니다.');
            unlock();
            return null;
        }
    }

    // Tracking 초기화: 레포트 삭제 + Tracking 체크 해제 (등록 전 원래 상태로)
    async function resetTracking(w) {
        const equipId = equipIdOf(w);
        try {
            const res = await fetch('/api/tracking/report', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrf_token') },
                body: JSON.stringify({ equipId, familyId: String(w.familyId) })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.status !== 'success') {
                alert(data.message || `초기화에 실패했습니다. (HTTP ${res.status})`);
                return false;
            }
        } catch (e) {
            console.error('Failed to reset tracking report:', e);
            alert('서버와의 통신에 실패했습니다.');
            return false;
        }
        reports.delete(`${equipId}|${w.familyId}`);
        saveReportCache();

        if (w.isFlagged) {
            const ok = await window.setTrackingFlag(w.site, w.equipKey, w.familyId, false);
            if (!ok) {
                alert('레포트는 삭제되었지만 Tracking 체크 해제에 실패했습니다. 다시 시도해주세요.');
                return false;
            }
            w.isFlagged = false;
        }
        if (typeof window.addSystemLog === 'function') {
            window.addSystemLog('RESET_TRACKING', w.equipKey, `Tracking 초기화 - 레포트 삭제 및 체크 해제 (LogID: ${w.familyId})`);
        }
        return true;
    }

    // PDF 출력: A4 인쇄용 창을 열고 브라우저 인쇄(PDF로 저장)
    // 레포트 창 하단 저장 완료 알림 (2초 후 사라짐)
    let toastTimer = null;
    function showReportToast(msg) {
        const footer = document.querySelector('#tracking-report-modal .tracking-report-footer');
        if (!footer) return;
        let toast = document.getElementById('tracking-report-toast');
        if (!toast) {
            toast = document.createElement('span');
            toast.id = 'tracking-report-toast';
            toast.className = 'tracking-report-toast';
            const cancelBtn = document.getElementById('btn-tracking-report-cancel');
            footer.insertBefore(toast, cancelBtn);
        }
        toast.textContent = '✔ ' + msg;
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 2000);
    }

    // [수정] 작업 이력의 작업 내용 칸에는 점검 결과를 표시 (표시만 바꾸고 저장 데이터는 그대로)
    //  - 증상/원인/조치사항으로 기록한 작업: 조치사항 / 메모로 기록한 작업: 메모
    //  - PDF·이미지와 레포트 창 작업 이력이 같은 내용을 쓰도록 공용
    function logContent(l) {
        const hasParts = ['symptom', 'cause', 'action'].some(k => String(l[k] || '').trim());
        const action = String(l.action || '').trim();
        return (hasParts && action) ? action : String(l.memo || '').trim();
    }

    // 레포트 창 하단 작업 이력 (PDF와 같은 내용, 열 때마다 접힌 상태로 시작)
    function renderReportLogs(w) {
        const tbody = document.getElementById('tracking-report-logs-tbody');
        if (!tbody) return;
        const logs = familyLogsOf(w);
        const v = s => esc(s === '' || s == null ? '-' : s);
        tbody.innerHTML = logs.length
            ? logs.map((l, i) => `
                <tr>
                    <td class="c">${i === 0 ? '최초' : '추<span class="tracking-logs-ga">가</span> ' + i}</td>
                    <td class="c">${v(l.date)}</td>
                    <td class="tracking-logs-content">${esc(logContent(l) || '-').replace(/\n/g, '<br>')}</td>
                    <td class="c tracking-logs-worker">${v(l.worker)}</td>
                </tr>`).join('')
            : '<tr><td colspan="4" class="tracking-parts-empty">작업 이력이 없습니다.</td></tr>';
        const cnt = document.getElementById('tracking-report-logs-count');
        if (cnt) cnt.textContent = `${logs.length}건`;
        setReportLogsOpen(false);
    }

    function setReportLogsOpen(open) {
        const box = document.getElementById('tracking-report-logs');
        const btn = document.getElementById('btn-tracking-report-logs-toggle');
        if (box) box.hidden = !open;
        if (btn) {
            btn.textContent = open ? '접기 ▲' : '펼치기 ▼';
            btn.setAttribute('aria-expanded', String(open));
        }
    }

    document.addEventListener('click', (e) => {
        if (!e.target.closest('#btn-tracking-report-logs-toggle')) return;
        const box = document.getElementById('tracking-report-logs');
        setReportLogsOpen(!!(box && box.hidden));
    });

    // targetWin: 클릭 시점에 미리 열어둔 창 (비동기 저장 후 팝업 차단 방지)
    // PDF 출력 / 이미지 복사 공용: 레포트 출력용 HTML 생성
    function buildReportHtml(w, disp, report) {
        const basic = buildBasic(w, disp);
        const logs = familyLogsOf(w);
        const nl2br = s => esc(s || '-').replace(/\n/g, '<br>');
        const v = s => esc(s === '' || s == null ? '-' : s);
        const safeName = `${w.site}_${disp.name}_${w.startDate}`.replace(/[\\/:*?"<>|\s]+/g, '_');

        const partRows = (report.partsItems || []).map((p, i) => `
            <tr>
                <td class="c">${i + 1}</td><td>${v(p.code)}</td><td class="spec">${v(p.spec)}</td><td>${v(p.partno)}</td><td class="c">${esc(p.qty)}</td>
            </tr>`).join('');

        const logRows = logs.map((l, i) => `
            <tr>
                <td class="c">${i === 0 ? '최초' : '추가 ' + i}</td>
                <td class="c">${v(l.date)}</td>
                <td>${nl2br(logContent(l))}</td>
                <td class="c">${v(l.worker)}</td>
            </tr>`).join('');

        const html = `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<title>Tracking_Report_${esc(safeName)}</title>
<style>
    @page { size: A4; margin: 14mm 22mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', sans-serif; color: #111; font-size: 11.5px; margin: 0; }
    .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111; padding-bottom: 6px; margin-bottom: 12px; }
    .head h1 { font-size: 20px; margin: 0; letter-spacing: 1px; }
    h2 { font-size: 13px; margin: 14px 0 6px; padding-left: 6px; border-left: 4px solid #1f6feb; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #999; padding: 5px 7px; vertical-align: top; word-break: break-all; }
    th { background: #eef2f7; font-weight: 700; text-align: left; white-space: nowrap; }
    .info { table-layout: fixed; }
    .info th { width: 14%; }
    .info td { width: 19.33%; }
    .person th { width: 14%; }
    .box td { min-height: 60px; height: 60px; white-space: normal; }
    .c { text-align: center; white-space: nowrap; }
    .note { margin-top: -1px; }
    td.spec { color: #666; }
    .foot { margin-top: 14px; font-size: 10px; color: #666; text-align: right; }
    tr { page-break-inside: avoid; }
    .parts { table-layout: fixed; }
    .split { table-layout: fixed; }
    .split td { height: 60px; }
    /* 화면 미리보기: 인쇄와 같은 A4 여백(상하 14mm, 좌우 22mm)을 가진 용지 형태로 표시 */
    @media screen {
        html { background: #e5e7eb; }
        body { width: 210mm; min-height: 297mm; margin: 16px auto; padding: 14mm 22mm; background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,.18); }
    }
</style></head>
<body>
    <div class="head">
        <h1>Tracking Report</h1>
    </div>

    <h2>기본 정보</h2>
    <table class="info">
        <tr><th>최초 작업일</th><td>${v(basic.startDate)}</td><th>사업장</th><td>${v(basic.site)}</td><th>설치 위치</th><td>${v(basic.location)}</td></tr>
        <tr><th>장비</th><td>${v(basic.model)}${basic.modelAbbr && basic.modelAbbr !== basic.model ? ' (' + v(basic.modelAbbr) + ')' : ''}</td><th>S/N</th><td>${v(basic.serial)}</td><th>고객사 장비명</th><td>${v(basic.custEquipName)}</td></tr>
        <tr><th>작업자</th><td colspan="5">${v(basic.workers)}</td></tr>
    </table>

    <h2>레포트 내용${report.closedAt ? ` <span style="font-weight:400;font-size:11px;color:#666">(정상화 완료 ${esc(report.closedAt)} · ${esc(report.closedBy || '-')})</span>` : ''}</h2>
    <table class="split">
        <colgroup><col style="width:13%"><col style="width:43.5%"><col style="width:43.5%"></colgroup>
        <tr><th></th><th class="c">초기 이슈 상황</th><th class="c">최종 확인 상황</th></tr>
        <tr><th>증상</th><td>${nl2br(report.symptom)}</td><td>${nl2br(report.finalSymptom || '')}</td></tr>
        <tr><th>원인</th><td>${nl2br(report.cause || '')}</td><td>${nl2br(report.finalCause || '')}</td></tr>
        <tr><th>조치사항</th><td>${nl2br(report.action)}</td><td>${nl2br(report.finalAction || '')}</td></tr>
    </table>
    <h2>필요물품</h2>
    <table class="parts">
        <colgroup><col style="width:36px"><col style="width:24%"><col><col style="width:18%"><col style="width:52px"></colgroup>
        <tr><th class="c">No</th><th>코드명</th><th>규격</th><th>품번</th><th class="c">수량</th></tr>
        ${partRows || '<tr><td colspan="5" class="c">등록된 필요물품이 없습니다.</td></tr>'}
    </table>
    <h2>협의 사항</h2>
    <table class="person"><tr><th>담당자</th><td>${v(report.discussionPerson)}</td><th>조치 예정일</th><td>${v(report.dueDate)}</td></tr></table>
    <table class="box" style="margin-top:-1px"><tr><td>${nl2br(report.discussion)}</td></tr></table>

    <h2>작업 이력</h2>
    <table>
        <tr><th class="c" style="width:52px">구분</th><th class="c" style="width:80px">작업일</th><th>작업 내용</th><th class="c" style="width:80px">작업자</th></tr>
        ${logRows || '<tr><td colspan="4" class="c">작업 이력이 없습니다.</td></tr>'}
    </table>

    <div class="foot">최종 수정: ${v(report.updatedBy)} (${v(report.updatedAt)})</div>
</body></html>`;
        return html;
    }

    function printReport(w, disp, report, targetWin) {
        if (!report) { if (targetWin) targetWin.close(); return; }
        const html = buildReportHtml(w, disp, report);
        const win = targetWin || window.open('', '_blank', 'width=900,height=1000');
        if (!win) {
            alert('팝업이 차단되었습니다. 브라우저에서 이 사이트의 팝업을 허용해주세요.');
            return;
        }
        win.document.open();
        win.document.write(html);
        win.document.close();
        const doPrint = () => { win.focus(); win.print(); };
        if (win.document.readyState === 'complete') setTimeout(doPrint, 300);
        else win.addEventListener('load', () => setTimeout(doPrint, 300));
    }

    // [이미지 복사] html2canvas 필요 시 1회 로드
    let html2canvasLoading = null;
    function loadHtml2canvas() {
        if (typeof window.html2canvas === 'function') return Promise.resolve();
        if (!html2canvasLoading) {
            html2canvasLoading = new Promise((resolve, reject) => {
                const sc = document.createElement('script');
                sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
                sc.onload = () => resolve();
                sc.onerror = () => { html2canvasLoading = null; reject(new Error('이미지 변환 모듈을 불러오지 못했습니다.')); };
                document.head.appendChild(sc);
            });
        }
        return html2canvasLoading;
    }

    // [이미지 복사] PDF 출력과 같은 형식(A4 용지, 같은 여백)으로 렌더링해 PNG Blob 생성
    async function renderReportImage(w, disp, report) {
        await loadHtml2canvas();
        const iframe = document.createElement('iframe');
        // A4 폭(210mm ≈ 794px) 기준, 화면 밖에서 렌더링
        iframe.style.cssText = 'position: fixed; left: -10000px; top: 0; width: 794px; height: 1123px; border: 0;';
        document.body.appendChild(iframe);
        try {
            const doc = iframe.contentDocument;
            doc.open();
            doc.write(buildReportHtml(w, disp, report));
            doc.close();
            // 화면 미리보기용 회색 배경/그림자 제거 (용지만 캡처)
            const st = doc.createElement('style');
            st.textContent = 'html{background:#fff !important;} body{margin:0 !important; box-shadow:none !important; min-height:0 !important;}';
            doc.head.appendChild(st);
            if (doc.fonts && doc.fonts.ready) await doc.fonts.ready;
            await new Promise(r => setTimeout(r, 50));
            const body = doc.body;
            iframe.style.height = body.scrollHeight + 'px';
            const canvas = await window.html2canvas(body, {
                scale: 2,
                backgroundColor: '#ffffff',
                logging: false,
                windowWidth: 794,
                windowHeight: body.scrollHeight
            });
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
            if (!blob) throw new Error('이미지 데이터를 생성하지 못했습니다.');
            return blob;
        } finally {
            iframe.remove();
        }
    }

    async function copyReportImage(btn) {
        if (!reportCtx) return;
        if (!document.getElementById('tracking-report-symptom').value.trim()) {
            alert('증상을 입력해주세요.');
            document.getElementById('tracking-report-symptom').focus();
            return;
        }
        const { w, disp } = reportCtx;
        const original = btn.textContent;
        btn.disabled = true;
        btn.textContent = '이미지 생성 중...';
        // 저장 → 이미지 생성 (클립보드 권한 유지를 위해 클릭 시점에 Promise 로 바로 기록 요청)
        const blobPromise = (async () => {
            const saved = await saveReport({ keepOpen: true }); // 자동 저장 (PDF 출력과 동일)
            if (!saved) throw new Error('__save_failed__');
            return renderReportImage(w, disp, saved);
        })();
        try {
            if (navigator.clipboard && window.ClipboardItem) {
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
                showReportToast('레포트 이미지가 복사되었습니다. (Ctrl+V로 붙여넣기)');
            } else {
                // 클립보드 이미지 쓰기 미지원 브라우저: 파일로 다운로드
                const blob = await blobPromise;
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `Tracking_Report_${w.site}_${disp.name}_${w.startDate}.png`.replace(/[\\/:*?"<>|\s]+/g, '_');
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
                showReportToast('클립보드 사용이 제한되어 이미지 파일로 저장했습니다.');
            }
        } catch (err) {
            const failed = await blobPromise.then(() => null, e => e);
            if (!(failed && failed.message === '__save_failed__')) { // 저장 실패는 saveReport 에서 이미 안내
                console.error('Failed to copy tracking report image:', err);
                alert('이미지 복사 중 오류가 발생했습니다: ' + ((failed || err).message || err));
            }
        } finally {
            btn.disabled = false;
            btn.textContent = original;
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
        on('btn-tracking-report-close', closeReportModal);
        on('btn-tracking-parts-add', addSelectedPart);
        const partsInput = partsInputEl();
        const partsList = partsListEl();
        if (partsInput && partsList) {
            partsInput.addEventListener('click', openPartsList);
            partsInput.addEventListener('input', () => {
                partsSelectedId = ''; // 다시 입력하면 선택 해제 후 검색
                partsActiveIdx = partsInput.value.trim() ? 0 : -1;
                openPartsList();
            });
            partsInput.addEventListener('keydown', (e) => {
                const max = Math.min(partsFiltered.length, PARTS_LIST_LIMIT) - 1;
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (partsList.hidden) { openPartsList(); return; }
                    partsActiveIdx = Math.min(max, partsActiveIdx + 1);
                    renderPartsList();
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    partsActiveIdx = Math.max(0, partsActiveIdx - 1);
                    renderPartsList();
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!partsList.hidden && partsActiveIdx >= 0) choosePart(partsActiveIdx);
                    else if (partsSelectedId) addSelectedPart();
                } else if (e.key === 'Escape') {
                    if (!partsList.hidden) {
                        e.preventDefault();
                        e.stopPropagation(); // 레포트 창이 닫히지 않도록
                        closePartsList();
                    }
                } else if (e.key === 'Tab') {
                    closePartsList();
                }
            });
            partsInput.addEventListener('blur', () => setTimeout(closePartsList, 150));
            // mousedown: 입력창 blur 보다 먼저 선택 처리
            partsList.addEventListener('mousedown', (e) => {
                e.preventDefault();
                const li = e.target.closest('.tracking-parts-option[data-idx]');
                if (li) choosePart(Number(li.dataset.idx));
            });
        }
        const partsQty = document.getElementById('tracking-parts-qty');
        if (partsQty) partsQty.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addSelectedPart(); } });
        on('btn-tracking-report-cancel', closeReportModal);
        on('btn-tracking-report-edit', startReportEdit); // [추가] 30분 수정 시작 (관리자)
        // [추가] 레포트 창 [재등록]: 정상화 완료 → Tracking 진행중(2단계)으로 (레포트 유지)
        on('btn-tracking-report-reregister', async () => {
            if (!reportCtx) return;
            const { w, disp } = reportCtx;
            if (!confirm(`[${w.site}] ${disp.name}\n${w.startDate} 작업을 Tracking 진행중으로 재등록하시겠습니까?\n(기존 레포트는 그대로 유지됩니다.)`)) return;
            const btn = document.getElementById('btn-tracking-report-reregister');
            if (btn) btn.disabled = true;
            const ok = await window.setTrackingFlag(w.site, w.equipKey, w.familyId, true);
            if (btn) btn.disabled = false;
            if (!ok) { alert('재등록에 실패했습니다. 다시 시도해주세요.'); return; }
            refreshList();
            if (typeof window.populateEquipmentIssues === 'function') window.populateEquipmentIssues();
            // 최신 상태(진행중)로 레포트 창 다시 표시 → [수정] [정상화 완료]
            const fresh = typeof window.collectTrackingWorksFor === 'function'
                ? window.collectTrackingWorksFor(w.site, w.equipKey).find(x => x.kind === 'log' && x.site === w.site &&
                    x.equipKey === w.equipKey && String(x.familyId) === String(w.familyId))
                : null;
            openReportModal(fresh || Object.assign({}, w, { isFlagged: true }), disp, 'edit', reportCtx.onSaved);
        });
        // [추가] 레포트 창 [초기화] (관리자): 레포트 삭제 + Tracking 해제
        on('btn-tracking-report-reset', async () => {
            if (!reportCtx || sessionStorage.getItem('userRole') !== 'superadmin') return; // [수정] 최종 관리자만
            const { w, disp } = reportCtx;
            const msg = `[${w.site}] ${disp.name}\n${w.startDate} 작업을 Tracking 등록 전 상태로 되돌리시겠습니까?` +
                '\n\n- 작성된 레포트가 삭제됩니다. (복구 불가)\n- Tracking 체크가 해제됩니다.';
            if (!confirm(msg)) return;
            const btn = document.getElementById('btn-tracking-report-reset');
            if (btn) btn.disabled = true;
            const ok = await resetTracking(w);
            if (btn) btn.disabled = false;
            if (!ok) return;
            closeReportModal();
            refreshList();
            if (typeof window.populateEquipmentIssues === 'function') window.populateEquipmentIssues();
        });
        on('btn-tracking-report-edit-done', () => finishReportEdit(false)); // [추가] 수정완료
        on('btn-tracking-report-save', async () => {
            const saved = await saveReport({ keepOpen: true }); // 저장 후 창 유지
            if (saved) showReportToast('레포트가 저장되었습니다.');
        });
        on('btn-tracking-report-pdf', async () => {
            if (!reportCtx) return;
            if (!document.getElementById('tracking-report-symptom').value.trim()) {
                alert('증상을 입력해주세요.');
                document.getElementById('tracking-report-symptom').focus();
                return;
            }
            // 클릭 시점에 인쇄 창을 먼저 열어 팝업 차단 방지
            const win = window.open('', '_blank', 'width=900,height=1000');
            if (!win) {
                alert('팝업이 차단되었습니다. 브라우저에서 이 사이트의 팝업을 허용해주세요.');
                return;
            }
            win.document.write('<p style="font-family:sans-serif;padding:20px;color:#555;">레포트 저장 중...</p>');
            const { w, disp } = reportCtx;
            const saved = await saveReport({ keepOpen: true }); // 자동 저장
            if (!saved) { win.close(); return; }
            printReport(w, disp, saved, win);
        });
        // 레포트 창 [정상화 완료]: 레포트 저장 → 정상화 완료 팝업 → 완료 시 레포트 창 새로 고침
        const closeWorkBtn = document.getElementById('btn-tracking-report-close-work');
        if (closeWorkBtn) closeWorkBtn.addEventListener('click', async () => {
            if (!reportCtx) return;
            const { w, disp } = reportCtx;
            const denied = trackingDeniedReason(w, '정상화 완료'); // [추가] 해당 사업장 관리자만
            if (denied) { alert(denied); return; }
            closeWorkBtn.disabled = true;
            const saved = await saveReport({ keepOpen: true });
            if (!saved) { closeWorkBtn.disabled = false; return; }
            const done = await window.openTrackingCloseModal(w.site, w.equipKey, w.familyId, {
                targetText: `[${w.site}] ${disp.name} · 최초 작업일 ${w.startDate}`,
                notice: w.nextPlanDate ? '※ 예정된 추가작업이 남아 있어 해당 작업이 완료될 때까지 진행중으로 표시됩니다.' : ''
            });
            if (!done) { closeWorkBtn.disabled = false; return; }
            refreshList();
            if (typeof window.populateEquipmentIssues === 'function') window.populateEquipmentIssues();
            // 최신 상태(체크 해제, 최종 확인 상황)로 레포트 창 다시 표시
            const fresh = typeof window.collectTrackingWorksFor === 'function'
                ? window.collectTrackingWorksFor(w.site, w.equipKey).find(x => x.kind === 'log' && x.site === w.site &&
                    x.equipKey === w.equipKey && String(x.familyId) === String(w.familyId))
                : null;
            openReportModal(fresh || Object.assign({}, w, { isFlagged: false }), disp, 'edit');
            showReportToast('정상화 완료 처리되었습니다.');
        });
        const copyBtn = document.getElementById('btn-tracking-report-copy');
        if (copyBtn) copyBtn.addEventListener('click', () => copyReportImage(copyBtn));
        document.addEventListener('keydown', (e) => {
            const modal = document.getElementById('tracking-report-modal');
            if (e.key === 'Escape' && modal && modal.style.display === 'flex') closeReportModal();
        });
        if (window.isDataLoaded) loadReports(); // DataLoaded 가 이미 지나간 경우 대비
    });

    window.renderTrackingPage = refreshList; // [수정] 다른 곳에서 상태를 바꾼 뒤 호출 → 목록 다시 받기

    // 추가 작업 내역 모달 연동: 레포트 존재 여부 / 레포트 창 열기
    window.trackingReportBridge = {
        // 정상화 완료 팝업 등 다른 곳에서 저장한 레포트를 캐시에 반영
        setReport(report) {
            if (!report || !report.equipId) return;
            reports.set(`${report.equipId}|${report.familyId}`, report);
            saveReportCache();
        },
        has(site, equipKey, familyId) {
            const eid = equipIdOf({ site, equipKey });
            return reports.has(`${eid}|${familyId}`);
        },
        // [수정] mode: 'edit'(레포트) / 'register'(Tracking 등록 - 레포트 작성 후 저장하면 Tracking 시작)
        open(site, equipKey, familyId, mode = 'edit', onSaved = null) {
            if (typeof window.collectTrackingWorksFor !== 'function') return false;
            (async () => {
                // [수정] 그 장비 데이터만 서버에서 받아 최신 상태로 계산 (실패하면 브라우저에 저장된 데이터 사용)
                const r = typeof window.loadEquipmentDetail === 'function'
                    ? await window.loadEquipmentDetail(equipIdOf({ site, equipKey })) : null;
                const s2 = r ? r.site : site;
                const k2 = r ? r.equipKey : equipKey;
                const w = window.collectTrackingWorksFor(s2, k2).find(x => x.kind === 'log' && String(x.familyId) === String(familyId));
                if (!w) { alert('해당 작업을 찾을 수 없습니다.'); return; }
                if (r) w.equipId = r.equipId;
                const models = JSON.parse(localStorage.getItem('equipment_models')) || [];
                // 이미 Tracking 중이면 등록 대신 레포트 창
                if (mode === 'register' && !w.isFlagged && getReport(w)) {
                    // [추가] 레포트가 이미 있으면 새로 쓰지 않고 재등록 (기존 레포트 유지)
                    if (!confirm('이미 작성된 레포트가 있습니다. 이 레포트로 Tracking을 다시 시작하시겠습니까?')) return;
                    window.setTrackingFlag(s2, k2, familyId, true).then(ok => {
                        if (!ok) { alert('Tracking 등록에 실패했습니다. 다시 시도해주세요.'); return; }
                        refreshList();
                        if (typeof onSaved === 'function') onSaved(getReport(w), true);
                    });
                    return;
                }
                const m = (mode === 'register' && !w.isFlagged) ? 'register' : 'edit';
                openReportModal(w, equipDisplay(s2, k2, models), m, onSaved);
            })();
            return true;
        }
    };

    // 다른 페이지의 추가 작업 내역에서 '레포트' 클릭 → 이 페이지로 이동 후 자동으로 레포트 창 열기
    function openPendingReport() {
        const raw = sessionStorage.getItem('openTrackingReport');
        if (!raw) return;
        sessionStorage.removeItem('openTrackingReport');
        try {
            const p = JSON.parse(raw);
            window.trackingReportBridge.open(p.site, p.equip, p.familyId, p.mode || 'edit');
        } catch (e) { /* ignore */ }
    }

    document.addEventListener('DOMContentLoaded', () => {
        const bind = (id, evt, fn) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener(evt, () => { fn(el); scheduleRender(); });
        };
        bind('tracking-site-filter', 'change', el => { state.site = el.value; });
        bind('tracking-type-filter', 'change', el => { state.type = el.value; });
        // [수정] 기간은 서버에서 적용 → 바꾸면 목록 다시 받기
        const periodEl = document.getElementById('tracking-period-filter');
        if (periodEl) periodEl.addEventListener('change', () => { state.period = Number(periodEl.value) || 0; loadWorks(); });
        bind('tracking-age-filter', 'change', el => { state.age = el.value; });
        bind('tracking-search-input', 'input', el => { state.keyword = el.value.trim().toLowerCase(); });

        const resetBtn = document.getElementById('btn-tracking-reset');
        if (resetBtn) resetBtn.addEventListener('click', () => {
            Object.assign(state, { status: '', site: '', type: '', period: 30, age: '', keyword: '' });
            const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
            set('tracking-search-input', '');
            set('tracking-period-filter', '30');
            set('tracking-age-filter', '');
            loadWorks(); // [수정] 기간이 바뀔 수 있으므로 목록 다시 받기
        });

        loadWorks(); // [추가] Tracking 목록 (서버 전용 목록)
        if (window.isDataLoaded) scheduleRender();
    });

    // 서버 데이터 동기화 완료 시 갱신 (로그인 직후 포함 - 레포트도 다시 로드)
    window.addEventListener('DataLoaded', () => {
        if (!worksReady) loadWorks(); // [추가] 로그인 직후 등 아직 목록을 못 받은 경우
        scheduleRender();
        loadReports();
    });

    // 추가작업 내역 / 작업 상세 모달이 닫히면(저장/수정 반영) 리스트 갱신
    document.addEventListener('DOMContentLoaded', () => {
        let timer = null;
        const observer = new MutationObserver(() => {
            const anyOpen = ['extra-work-history-modal', 'event-detail-modal'].some(id => {
                const el = document.getElementById(id);
                return el && el.style.display !== 'none' && el.style.display !== '';
            });
            if (!anyOpen) {
                clearTimeout(timer);
                timer = setTimeout(refreshList, 200); // [수정] 저장·수정 반영된 목록 다시 받기
            }
        });
        ['extra-work-history-modal', 'event-detail-modal'].forEach(id => {
            const el = document.getElementById(id);
            if (el) observer.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
        });
    });
})();

/* [추가] 모바일: Tracking 목록 높이를 화면에 맞춰 자동 조절 (목록 위쪽부터 화면 아래까지, 나머지는 목록 안에서 스크롤) */
(function () {
    const mq = window.matchMedia('(max-width: 768px)');
    function fitTrackingListHeight() {
        const wrap = document.querySelector('.tracking-table-wrapper');
        if (!wrap) return;
        if (!mq.matches) {
            wrap.style.height = '';
            wrap.style.maxHeight = '';
            wrap.style.flex = '';
            return;
        }
        const viewH = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
        // [수정] 스크롤 위치와 상관없는 '페이지 맨 위 → 목록 시작' 거리 (스크롤된 상태에서 계산이 틀어져 목록이 커지던 문제)
        let top = 0;
        for (let el = wrap; el; el = el.offsetParent) top += el.offsetTop;
        // 목록 위 영역(제목·건수·필터)을 뺀 나머지 화면 높이 (위 영역이 너무 길면 화면의 40%는 확보), 화면 높이를 넘지 않게
        const h = Math.min(Math.floor(viewH * 0.9), Math.max(260, Math.floor(viewH - Math.min(Math.max(0, top), viewH * 0.6) - 12)));
        // [수정] flex: 1 이면 height가 무시되어 목록이 내용만큼 늘어나므로 고정 높이로 (최대 높이도 같이)
        wrap.style.flex = '0 0 auto';
        wrap.style.height = h + 'px';
        wrap.style.maxHeight = h + 'px';
    }
    window.fitTrackingListHeight = fitTrackingListHeight;
    window.addEventListener('resize', fitTrackingListHeight);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', fitTrackingListHeight);
    if (mq.addEventListener) mq.addEventListener('change', fitTrackingListHeight);
    document.addEventListener('DOMContentLoaded', () => setTimeout(fitTrackingListHeight, 0));
    window.addEventListener('load', fitTrackingListHeight);
})();
